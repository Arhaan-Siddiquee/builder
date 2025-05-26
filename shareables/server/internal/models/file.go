package models

import (
	"time"
)

type FileMetadata struct {
	ID          string    `json:"id"`
	Filename    string    `json:"filename"`
	Size        int64     `json:"size"`
	ContentType string    `json:"contentType"`
	UploadDate  time.Time `json:"uploadDate"`
	ExpiryDate  time.Time `json:"expiryDate"`
	Password    string    `json:"-"`
	IsProtected bool      `json:"isProtected"`
}