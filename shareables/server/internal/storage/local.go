package storage

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"os"
	"path/filepath"
	"shareables/internal/models"
	"time"
)

type LocalStorage struct {
	basePath string
}

func NewLocalStorage(basePath string) (*LocalStorage, error) {
	if err := os.MkdirAll(basePath, 0755); err != nil {
		return nil, fmt.Errorf("failed to create storage directory: %v", err)
	}
	return &LocalStorage{basePath: basePath}, nil
}

func (s *LocalStorage) SaveFile(fileHeader *multipart.FileHeader, password string, expiryDuration string) (*models.FileMetadata, error) {
	// Parse expiry duration
	expiry, err := parseExpiryDuration(expiryDuration)
	if err != nil {
		return nil, err
	}

	// Open the uploaded file
	file, err := fileHeader.Open()
	if err != nil {
		return nil, fmt.Errorf("failed to open uploaded file: %v", err)
	}
	defer file.Close()

	// Generate a unique ID for the file
	id := generateID(fileHeader.Filename)

	// Create the directory for the file
	fileDir := filepath.Join(s.basePath, id)
	if err := os.MkdirAll(fileDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create file directory: %v", err)
	}

	// Create the file on disk
	filePath := filepath.Join(fileDir, fileHeader.Filename)
	dst, err := os.Create(filePath)
	if err != nil {
		return nil, fmt.Errorf("failed to create file on disk: %v", err)
	}
	defer dst.Close()

	// Copy the file content
	if _, err := io.Copy(dst, file); err != nil {
		return nil, fmt.Errorf("failed to save file content: %v", err)
	}

	// Hash the password if provided
	var hashedPassword string
	if password != "" {
		hashedPassword = hashPassword(password)
	}

	// Create and return file metadata
	metadata := &models.FileMetadata{
		ID:          id,
		Filename:    fileHeader.Filename,
		Size:        fileHeader.Size,
		ContentType: fileHeader.Header.Get("Content-Type"),
		UploadDate:  time.Now(),
		ExpiryDate:  expiry,
		Password:    hashedPassword,
		IsProtected: password != "",
	}

	// Save metadata to a JSON file
	metadataPath := filepath.Join(fileDir, "metadata.json")
	if err := saveMetadata(metadataPath, metadata); err != nil {
		return nil, fmt.Errorf("failed to save metadata: %v", err)
	}

	return metadata, nil
}

func (s *LocalStorage) GetFile(id string) (*models.FileMetadata, string, error) {
	fileDir := filepath.Join(s.basePath, id)
	metadataPath := filepath.Join(fileDir, "metadata.json")

	metadata, err := loadMetadata(metadataPath)
	if err != nil {
		return nil, "", err
	}

	// Check if file has expired
	if time.Now().After(metadata.ExpiryDate) {
		return nil, "", errors.New("file has expired")
	}

	filePath := filepath.Join(fileDir, metadata.Filename)
	return metadata, filePath, nil
}

func (s *LocalStorage) VerifyPassword(id string, password string) (bool, error) {
	fileDir := filepath.Join(s.basePath, id)
	metadataPath := filepath.Join(fileDir, "metadata.json")

	metadata, err := loadMetadata(metadataPath)
	if err != nil {
		return false, err
	}

	if !metadata.IsProtected {
		return true, nil
	}

	hashedInput := hashPassword(password)
	return hashedInput == metadata.Password, nil
}

func parseExpiryDuration(duration string) (time.Time, error) {
	now := time.Now()

	switch duration {
	case "1h":
		return now.Add(1 * time.Hour), nil
	case "1d":
		return now.Add(24 * time.Hour), nil
	case "7d":
		return now.Add(7 * 24 * time.Hour), nil
	case "30d":
		return now.Add(30 * 24 * time.Hour), nil
	default:
		return now.Add(7 * 24 * time.Hour), nil
	}
}

func hashPassword(password string) string {
	hash := sha256.Sum256([]byte(password))
	return hex.EncodeToString(hash[:])
}

func generateID(filename string) string {
	timestamp := time.Now().UnixNano()
	hash := sha256.Sum256([]byte(fmt.Sprintf("%s%d", filename, timestamp)))
	return hex.EncodeToString(hash[:16]) // Use first 16 bytes as ID
}