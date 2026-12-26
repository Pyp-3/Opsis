package main

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"github.com/Pyp-3/Opsis/apps/desktop/internal/desktop"
)

func TestPackWindowsRuntimeForDesktopExtraction(t *testing.T) {
	root := t.TempDir()
	files := []string{"node.exe", "NODE-LICENSE", "api/desktop.mjs", "api/node_modules/@scope/native module/bin/napi-v3/win32/x64/dependency.dll"}
	for _, name := range files {
		path := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(name), 0644); err != nil {
			t.Fatal(err)
		}
	}
	var encoded bytes.Buffer
	if err := pack(root, &encoded); err != nil {
		t.Fatal(err)
	}
	extracted, err := desktop.ExtractRuntime(encoded.Bytes(), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range files {
		content, err := os.ReadFile(filepath.Join(extracted, name))
		if err != nil || string(content) != name {
			t.Fatalf("missing or damaged %s: %v", name, err)
		}
	}
}

func TestFailedPackingReportsTheWriteError(t *testing.T) {
	file, err := os.CreateTemp(t.TempDir(), "archive")
	if err != nil {
		t.Fatal(err)
	}
	file.Close()
	if pack(t.TempDir(), file) == nil {
		t.Fatal("lost output error")
	}
}
