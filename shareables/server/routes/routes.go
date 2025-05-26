package routes

import (
	"net/http"
	"shareables/internal/storage"
	"shareables/handlers"

	"github.com/go-chi/chi/v5"
)

func SetupFileRoutes(r *chi.Mux, storage storage.Storage) {
	fileHandler := handlers.NewFileHandler(storage)

	r.Route("/api", func(r chi.Router) {
		r.Post("/upload", fileHandler.UploadFile)
		r.Get("/download/{id}", fileHandler.DownloadFile)
		r.Get("/file/{id}", fileHandler.GetFileInfo)
	})

	// Serve static files (for the frontend in production)
	r.Get("/*", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "../client/dist/index.html")
	})
}