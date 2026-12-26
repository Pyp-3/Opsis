package generation

import (
	"context"
	"encoding/json"
	"github.com/Pyp-3/Opsis/apps/desktop/internal/harness"
	"io"
	"net/http"
	"strings"
	"testing"
)

type catalogueRunner struct {
	t      *testing.T
	checks int
}

func (r *catalogueRunner) Run(_ context.Context, req harness.Request, _ func(string)) (string, error) {
	codex := strings.Contains(req.Executable, "codex")
	if req.Args[0] == "--version" {
		if codex {
			return "codex-cli 0.180.0", nil
		}
		return "2.1.290 (Claude Code)", nil
	}
	r.checks++
	if codex {
		a := `{"id":3,"result":{"data":[{"model":"dynamic","displayName":"Dynamic"},{"model":"private","hidden":true}]}}`
		b := `{"id":4,"result":{"account":{"planType":"plus","email":"private@example.org"}}}`
		if !strings.Contains(req.Stdin, "model/list") || !strings.Contains(req.Stdin, "account/read") || req.Until == nil || req.Until(a) || !req.Until(b) {
			r.t.Error("missing model and account discovery")
		}
		return a + "\n" + b, nil
	}
	reply := `{"type":"control_response","response":{"request_id":"opsis-models","subtype":"success","response":{"account":{"subscriptionType":"max","email":"private@example.org"},"models":[{"value":"dynamic","displayName":"Dynamic"}]}}}`
	if !strings.Contains(req.Stdin, "control_request") || strings.Contains(req.Stdin, "user") || req.Until == nil || !req.Until(reply) {
		r.t.Error("expected Claude control request only")
	}
	return reply, nil
}
func TestModelCataloguesServeSanitizedMetadata(t *testing.T) {
	fakeExecutable(t, "claude")
	fakeExecutable(t, "codex")
	t.Setenv("OPSIS_LIMIT_CHECKS", "on")
	runner := &catalogueRunner{t: t}
	discover := engineFor(t, runner).ModelCatalogues()
	for agent, plan := range map[string]string{"codex": "plus", "claude": "max"} {
		for range 2 {
			data, err := discover(context.Background(), json.RawMessage(`{"provider":"`+agent+`","connection":"cli"}`))
			if err != nil || strings.Contains(string(data), "private") || !strings.Contains(string(data), `"plan":"`+plan+`"`) || !strings.Contains(string(data), `"id":"dynamic"`) {
				t.Fatal(err, string(data))
			}
		}
	}
	if runner.checks != 2 {
		t.Fatal("checks not shared")
	}
}

func TestNativeCatalogueOnlyUsesFixedModelGET(t *testing.T) {
	t.Setenv("OPSIS_LIMIT_CHECKS", "on")
	t.Setenv("OPSIS_KIMI_API_KEY", "fixture-key")
	engine := engineFor(t, nil)
	engine.ProviderKeys = &ProviderKeys{}
	original := providerHTTPClient
	defer func() { providerHTTPClient = original }()
	providerHTTPClient = &http.Client{Transport: providerRoundTrip(func(r *http.Request) (*http.Response, error) {
		if r.Method != "GET" || r.URL.String() != "https://api.moonshot.ai/v1/models" {
			t.Error("unexpected provider request")
		}
		return &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(`{"data":[{"id":"kimi-latest","context_length":64000}]}`))}, nil
	})}
	data, err := engine.ModelCatalogues()(context.Background(), json.RawMessage(`{"provider":"kimi","connection":"api"}`))
	if err != nil || !strings.Contains(string(data), `"contextTokens":64000`) || strings.Contains(string(data), "fixture-key") {
		t.Fatal(err, string(data))
	}
}
