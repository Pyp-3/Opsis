package generation

import (
	"context"
	"encoding/json"
	"os"
	"sync"
	"time"
)

type catalogueEntry struct {
	started time.Time
	ready   chan struct{}
	result  json.RawMessage
	err     error
}

// The request is canonical JSON validated by the shared contract. All members
// use the same host connection, so concurrent checks share a bounded lookup.
func (e *Engine) ModelCatalogues() func(context.Context, json.RawMessage) (json.RawMessage, error) {
	var mu sync.Mutex
	entries := map[string]*catalogueEntry{}
	return func(ctx context.Context, query json.RawMessage) (json.RawMessage, error) {
		key := string(query)
		mu.Lock()
		entry := entries[key]
		if entry == nil || time.Since(entry.started) >= LimitCheckInterval {
			entry = &catalogueEntry{started: time.Now(), ready: make(chan struct{})}
			entries[key] = entry
			go func() {
				defer close(entry.ready)
				check, cancel := context.WithTimeout(context.Background(), 35*time.Second)
				defer cancel()
				entry.result, entry.err = e.execute(check, "providerModels", []string{key, os.Getenv("OPSIS_LIMIT_CHECKS")}, nil)
			}()
		}
		mu.Unlock()
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-entry.ready:
			return entry.result, entry.err
		}
	}
}
