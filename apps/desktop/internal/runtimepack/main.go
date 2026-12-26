// Command runtimepack writes the link-free Windows speech runtime in the
// tar+gzip format read by desktop.ExtractRuntime. Windows' system tar crashed
// during creation on hosted runners, after successfully unpacking Node.
package main

import (
	"archive/tar"
	"compress/gzip"
	"errors"
	"io"
	"log"
	"os"
)

func pack(root string, output io.Writer) error {
	compressed := gzip.NewWriter(output)
	archive := tar.NewWriter(compressed)
	return errors.Join(archive.AddFS(os.DirFS(root)), archive.Close(), compressed.Close())
}

func main() {
	if len(os.Args) != 3 {
		log.Fatal("usage: runtimepack runtime-directory output.tar.gz")
	}
	output, err := os.Create(os.Args[2])
	if err != nil {
		log.Fatal(err)
	}
	if err := errors.Join(pack(os.Args[1], output), output.Close()); err != nil {
		log.Fatal(err)
	}
}
