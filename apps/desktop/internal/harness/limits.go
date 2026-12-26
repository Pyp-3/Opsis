package harness

import (
	"context"
	"encoding/json"
	"os"
	"time"
)

// LimitCheck is the shared no-call limit check (apps/api/src/harness/limits.ts): Claude's local
// `/usage` command, or Codex's `account/rateLimits/read` over its app-server's stdio.
type LimitCheck struct {
	Executable  string
	Args        []string
	Stdin       string
	Environment map[string]string
	// UntilResponseID keeps stdin open until the JSON-RPC response with this ID arrives.
	UntilResponseID *int
	AlsoWaitForID   *int
	UntilControlID  string
	Provider        string
	Timeout         time.Duration
}

// CheckLimits runs a limit check in a private, disposable directory and returns its stdout.
func CheckLimits(ctx context.Context, runner Runner, check LimitCheck) (string, error) {
	directory, err := os.MkdirTemp("", "opsis-limits-")
	if err != nil {
		return "", Error("harness_missing")
	}
	defer os.RemoveAll(directory)
	if check.Provider == "grok" {
		if err := checkGrokConfig(); err != nil {
			return "", err
		}
	}
	environment := ChildEnvironment()
	for key, value := range check.Environment {
		if value == "." {
			value = directory
		}
		environment = append(environment, key+"="+value)
	}
	request := Request{
		Executable:  check.Executable,
		Args:        check.Args,
		Stdin:       check.Stdin,
		Directory:   directory,
		Environment: environment,
		Timeout:     min(max(check.Timeout, time.Second), 60*time.Second),
		MaxInput:    4096,
		MaxOutput:   2_000_000,
		MaxError:    2_000_000,
	}
	if check.UntilResponseID != nil || check.UntilControlID != "" {
		waiting := map[int]bool{}
		for _, id := range []*int{check.UntilResponseID, check.AlsoWaitForID} {
			if id != nil {
				waiting[*id] = true
			}
		}
		request.Until = func(line string) bool {
			var message struct {
				ID       *int   `json:"id"`
				Type     string `json:"type"`
				Response struct {
					RequestID string `json:"request_id"`
				} `json:"response"`
			}
			if json.Unmarshal([]byte(line), &message) != nil {
				return false
			}
			if check.UntilControlID != "" {
				return message.Type == "control_response" && message.Response.RequestID == check.UntilControlID
			}
			if message.ID != nil {
				delete(waiting, *message.ID)
			}
			return len(waiting) == 0
		}
	}
	return runner.Run(ctx, request, nil)
}
