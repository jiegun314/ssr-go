package updater

import (
	"archive/zip"
	"os"
	"path/filepath"
	"testing"
)

func TestNormalizeAndCompareVersions(t *testing.T) {
	tests := []struct {
		v1       string
		v2       string
		expected int
	}{
		{"v3.1.13", "v3.1.12", 1},
		{"3.1.12", "3.1.12", 0},
		{"3.1.12+dirty", "3.1.12", 0},
		{"v3.1.12-rc.1", "3.1.12", 0},
		{"v3.2.0", "v3.1.12", 1},
		{"v3.1.11", "v3.1.12", -1},
		{"v4.0.0", "v3.9.9", 1},
		{"3.1.13", "版本 3.1.13", 0},
		{"版本 3.1.13", "3.1.13", 0},
		{"3.1.14", "版本 3.1.13", 1},
		{"版本 3.1.13", "3.1.14", -1},
		{"版本 3.1.13+dirty", "3.1.13", 0},
	}

	for _, tt := range tests {
		got := CompareVersions(NormalizeVersion(tt.v1), NormalizeVersion(tt.v2))
		if got != tt.expected {
			t.Errorf("CompareVersions(%q, %q) = %d; want %d", tt.v1, tt.v2, got, tt.expected)
		}
	}
}

func TestExtractZip(t *testing.T) {
	tempDir := t.TempDir()
	zipPath := filepath.Join(tempDir, "test.zip")
	destDir := filepath.Join(tempDir, "extracted")

	// 创建测试 zip
	zf, err := os.Create(zipPath)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(zf)

	file1, err := zw.Create("hello.txt")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file1.Write([]byte("world"))

	subFile, err := zw.Create("sub/test.txt")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = subFile.Write([]byte("nested"))

	_ = zw.Close()
	_ = zf.Close()

	if err := ExtractZip(zipPath, destDir); err != nil {
		t.Fatalf("ExtractZip 失败：%v", err)
	}

	c1, err := os.ReadFile(filepath.Join(destDir, "hello.txt"))
	if err != nil || string(c1) != "world" {
		t.Errorf("解压根文件不正确：%s, err: %v", string(c1), err)
	}

	c2, err := os.ReadFile(filepath.Join(destDir, "sub", "test.txt"))
	if err != nil || string(c2) != "nested" {
		t.Errorf("解压子文件不正确：%s, err: %v", string(c2), err)
	}
}
