// 3Dokploy Go server: lightweight, zero-dependency read-only proxy for Dokploy + static SPA host.
// Adds concurrent /api/batch fan-out using goroutines over a shared HTTP connection pool.
package main

import (
	"bufio"
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

const requestTimeout = 25 * time.Second

var readOnly = map[string]bool{
	"settings.getDokployVersion":         true,
	"project.all":                        true,
	"project.one":                        true,
	"deployment.allCentralized":          true,
	"deployment.all":                     true,
	"deployment.allByCompose":            true,
	"deployment.readLogs":                true,
	"swarm.getContainerStats":            true,
	"docker.getContainersByAppNameMatch": true,
	"swarm.getNodes":                     true,
	"swarm.getNodeInfo":                  true,
	"application.one":                    true,
	"compose.one":                        true,
	"postgres.one":                       true,
	"mysql.one":                          true,
	"mariadb.one":                        true,
	"mongo.one":                          true,
	"redis.one":                          true,
	"libsql.one":                         true,
}

var secretKeyRe = regexp.MustCompile(`(?i)password|secret|token|api[-_]?key|ssh[-_]?key|private[-_]?key|credential|certificate|env$|buildargs`)

type config struct {
	Port           string
	StaticDir      string
	DokployURL     string
	DokployAPIKey  string
	BasicUser      string
	BasicPass      string
	FrameAncestors string
}

func loadDotEnv(paths ...string) {
	for _, p := range paths {
		f, err := os.Open(p)
		if err != nil {
			continue
		}
		sc := bufio.NewScanner(f)
		for sc.Scan() {
			line := strings.TrimSpace(sc.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			k, v, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			k = strings.TrimSpace(k)
			v = strings.Trim(strings.TrimSpace(v), `"'`)
			if k != "" && os.Getenv(k) == "" {
				_ = os.Setenv(k, v)
			}
		}
		_ = f.Close()
	}
}

func normalizeURL(raw string) (string, error) {
	s := strings.TrimSpace(raw)
	if !strings.HasPrefix(s, "http://") && !strings.HasPrefix(s, "https://") {
		s = "https://" + s
	}
	u, err := url.Parse(s)
	if err != nil || u.Host == "" {
		return "", fmt.Errorf("DOKPLOY_URL is not a valid URL: %s", raw)
	}
	re := regexp.MustCompile(`(?i)/(api|swagger)(/.*)?$`)
	path := strings.TrimRight(re.ReplaceAllString(u.Path, ""), "/")
	return fmt.Sprintf("%s://%s%s", u.Scheme, u.Host, path), nil
}

func loadConfig() (config, error) {
	loadDotEnv(".env.local", ".env")
	rawURL := strings.TrimSpace(os.Getenv("DOKPLOY_URL"))
	apiKey := strings.TrimSpace(os.Getenv("DOKPLOY_API_KEY"))
	if rawURL == "" || apiKey == "" {
		return config{}, errors.New("DOKPLOY_URL and DOKPLOY_API_KEY must be set in .env.local or environment")
	}
	norm, err := normalizeURL(rawURL)
	if err != nil {
		return config{}, err
	}
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "3000"
	}
	staticDir := strings.TrimSpace(os.Getenv("STATIC_DIR"))
	if staticDir == "" {
		staticDir = "dist"
	}
	fa := strings.TrimSpace(os.Getenv("FRAME_ANCESTORS"))
	if fa == "" {
		fa = "'none'"
	}
	var user, pass string
	if auth := os.Getenv("BASIC_AUTH"); auth != "" {
		if u, p, ok := strings.Cut(auth, ":"); ok && u != "" && p != "" {
			user, pass = u, p
		}
	}
	return config{
		Port:           port,
		StaticDir:      staticDir,
		DokployURL:     norm,
		DokployAPIKey:  apiKey,
		BasicUser:      user,
		BasicPass:      pass,
		FrameAncestors: fa,
	}, nil
}

func redact(v any) any {
	switch x := v.(type) {
	case []any:
		out := make([]any, len(x))
		for i, item := range x {
			out[i] = redact(item)
		}
		return out
	case map[string]any:
		out := make(map[string]any, len(x))
		for k, val := range x {
			if !secretKeyRe.MatchString(k) {
				out[k] = redact(val)
			}
		}
		return out
	default:
		return v
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func fetchProcedure(ctx context.Context, client *http.Client, cfg config, procedure, rawQuery string) (int, any) {
	if !readOnly[procedure] {
		return http.StatusForbidden, map[string]string{
			"error": fmt.Sprintf("3Dokploy only reads from Dokploy; %s is not an allowed endpoint.", procedure),
		}
	}
	target := cfg.DokployURL + "/api/" + procedure
	if rawQuery != "" {
		target += "?" + rawQuery
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return http.StatusBadGateway, map[string]string{"error": err.Error()}
	}
	req.Header.Set("x-api-key", cfg.DokployAPIKey)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "3dokploy-go")

	res, err := client.Do(req)
	if err != nil {
		return http.StatusBadGateway, map[string]string{"error": fmt.Sprintf("Can't reach Dokploy: %v", err)}
	}
	defer res.Body.Close()

	if res.StatusCode >= 300 && res.StatusCode < 400 {
		return http.StatusBadGateway, map[string]string{"error": "Dokploy redirected; update DOKPLOY_URL to the final address."}
	}
	if res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden {
		return http.StatusUnauthorized, map[string]string{"error": "Dokploy rejected DOKPLOY_API_KEY."}
	}
	if !strings.Contains(res.Header.Get("Content-Type"), "json") {
		return http.StatusBadGateway, map[string]string{"error": fmt.Sprintf("DOKPLOY_URL returned non-JSON (HTTP %d).", res.StatusCode)}
	}

	body, err := io.ReadAll(io.LimitReader(res.Body, 16<<20))
	if err != nil {
		return http.StatusBadGateway, map[string]string{"error": "Failed reading Dokploy response."}
	}
	var data any
	if err := json.Unmarshal(body, &data); err != nil {
		return http.StatusBadGateway, map[string]string{"error": "Dokploy sent malformed JSON."}
	}
	if res.StatusCode >= 400 {
		return http.StatusBadGateway, map[string]string{"error": fmt.Sprintf("Dokploy %s returned HTTP %d", procedure, res.StatusCode)}
	}
	return http.StatusOK, redact(data)
}

func main() {
	cfg, err := loadConfig()
	if err != nil {
		log.Fatalf("[3dokploy-go] %v", err)
	}

	client := &http.Client{
		Timeout: requestTimeout,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
		Transport: &http.Transport{
			MaxIdleConns:        64,
			MaxIdleConnsPerHost: 32,
			IdleConnTimeout:     90 * time.Second,
		},
	}

	csp := strings.Join([]string{
		"default-src 'self'",
		"script-src 'self'",
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob:",
		"font-src 'self' data:",
		"connect-src 'self'",
		"worker-src 'self' blob:",
		"frame-ancestors " + cfg.FrameAncestors,
		"base-uri 'self'",
		"form-action 'self'",
	}, "; ")

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	})

	// Concurrent batch endpoint: /api/batch?p=project.all&p=swarm.getContainerStats
	mux.HandleFunc("GET /api/batch", func(w http.ResponseWriter, r *http.Request) {
		procs := r.URL.Query()["p"]
		if len(procs) == 0 || len(procs) > 25 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Provide 1..25 ?p=<procedure> params."})
			return
		}
		results := make(map[string]any, len(procs))
		var mu sync.Mutex
		var wg sync.WaitGroup
		for _, p := range procs {
			wg.Add(1)
			go func(proc string) {
				defer wg.Done()
				code, payload := fetchProcedure(r.Context(), client, cfg, proc, "")
				mu.Lock()
				results[proc] = map[string]any{"status": code, "data": payload}
				mu.Unlock()
			}(p)
		}
		wg.Wait()
		writeJSON(w, http.StatusOK, results)
	})

	mux.HandleFunc("GET /api/{procedure}", func(w http.ResponseWriter, r *http.Request) {
		proc := r.PathValue("procedure")
		code, payload := fetchProcedure(r.Context(), client, cfg, proc, r.URL.RawQuery)
		writeJSON(w, code, payload)
	})

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Not found"})
			return
		}
		if _, err := os.Stat(cfg.StaticDir); err != nil {
			http.NotFound(w, r)
			return
		}
		clean := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
		target := filepath.Join(cfg.StaticDir, clean)
		if info, err := os.Stat(target); err == nil && !info.IsDir() {
			http.ServeFile(w, r, target)
			return
		}
		http.ServeFile(w, r, filepath.Join(cfg.StaticDir, "index.html"))
	})

	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if cfg.BasicUser != "" {
			u, p, ok := r.BasicAuth()
			uMatch := subtle.ConstantTimeCompare([]byte(u), []byte(cfg.BasicUser)) == 1
			pMatch := subtle.ConstantTimeCompare([]byte(p), []byte(cfg.BasicPass)) == 1
			if !ok || !uMatch || !pMatch {
				w.Header().Set("WWW-Authenticate", `Basic realm="3Dokploy"`)
				http.Error(w, "Unauthorized", http.StatusUnauthorized)
				return
			}
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Content-Security-Policy", csp)
		}
		mux.ServeHTTP(w, r)
	})

	addr := ":" + cfg.Port
	log.Printf("[3dokploy-go] listening on http://localhost%s → %s", addr, cfg.DokployURL)
	log.Fatal(http.ListenAndServe(addr, handler))
}
