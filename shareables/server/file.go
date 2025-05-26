package handlers

import (
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"shareables/internal/models"
	"shareables/internal/storage"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/render"
)

type FileHandler struct {
	storage storage.Storage
}

func NewFileHandler(storage storage.Storage) *FileHandler {
	return &FileHandler{storage: storage}
}

func (h *FileHandler) UploadFile(w http.ResponseWriter, r *http.Request) {
	err := r.ParseMultipartForm(100 << 20)
	if err != nil {
		render.Status(r, http.StatusBadRequest)
		render.JSON(w, r, map[string]string{"error": "Failed to parse multipart form"})
		return
	}

	files := r.MultipartForm.File["files"]
	if len(files) == 0 {
		render.Status(r, http.StatusBadRequest)
		render.JSON(w, r, map[string]string{"error": "No files uploaded"})
		return
	}

	password := r.FormValue("password")
	expiry := r.FormValue("expiry")
	if expiry == "" {
		expiry = "7d" 
	}

	file := files[0]
	metadata, err := h.storage.SaveFile(file, password, expiry)
	if err != nil {
		log.Printf("Failed to save file: %v", err)
		render.Status(r, http.StatusInternalServerError)
		render.JSON(w, r, map[string]string{"error": "Failed to save file"})
		return
	}

	render.JSON(w, r, map[string]string{
		"id":          metadata.ID,
		"filename":    metadata.Filename,
		"expiry_date": metadata.ExpiryDate.Format(time.RFC3339),
		"is_protected": metadata.IsProtected,
	})
}

func (h *FileHandler) DownloadFile(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		render.Status(r, http.StatusBadRequest)
		render.JSON(w, r, map[string]string{"error": "Missing file ID"})
		return
	}

	password := r.URL.Query().Get("password")
	valid, err := h.storage.VerifyPassword(id, password)
	if err != nil {
		render.Status(r, http.StatusNotFound)
		render.JSON(w, r, map[string]string{"error": "File not found"})
		return
	}

	if !valid {
		render.Status(r, http.StatusUnauthorized)
		render.JSON(w, r, map[string]string{"error": "Invalid password"})
		return
	}

	metadata, filePath, err := h.storage.GetFile(id)
	if err != nil {
		render.Status(r, http.StatusNotFound)
		render.JSON(w, r, map[string]string{"error": "File not found or expired"})
		return
	}

	file, err := http.Dir(".").Open(filePath)
	if err != nil {
		render.Status(r, http.StatusInternalServerError)
		render.JSON(w, r, map[string]string{"error": "Failed to open file"})
		return
	}
	defer file.Close()

	fileInfo, err := file.Stat()
	if err != nil {
		render.Status(r, http.StatusInternalServerError)
		render.JSON(w, r, map[string]string{"error": "Failed to get file info"})
		return
	}

	w.Header().Set("Content-Disposition", "attachment; filename="+metadata.Filename)
	w.Header().Set("Content-Type", metadata.ContentType)
	w.Header().Set("Content-Length", string(fileInfo.Size()))

	_, err = io.Copy(w, file)
	if err != nil {
		log.Printf("Failed to stream file: %v", err)
	}
}

func (h *FileHandler) GetFileInfo(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		render.Status(r, http.StatusBadRequest)
		render.JSON(w, r, map[string]string{"error": "Missing file ID"})
		return
	}

	metadata, _, err := h.storage.GetFile(id)
	if err != nil {
		render.Status(r, http.StatusNotFound)
		render.JSON(w, r, map[string]string{"error": "File not found or expired"})
		return
	}

	response := struct {
		ID          string    `json:"id"`
		Filename    string    `json:"filename"`
		Size        int64     `json:"size"`
		UploadDate  time.Time `json:"upload_date"`
		ExpiryDate  time.Time `json:"expiry_date"`
		IsProtected bool      `json:"is_protected"`
	}{
		ID:          metadata.ID,
		Filename:    metadata.Filename,
		Size:        metadata.Size,
		UploadDate:  metadata.UploadDate,
		ExpiryDate:  metadata.ExpiryDate,
		IsProtected: metadata.IsProtected,
	}

	render.JSON(w, r, response)
}