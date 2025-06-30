# Shareables - Secure File Sharing via Links  

## Overview  
Shareables is a secure file-sharing system built with a **Go backend** and a **TypeScript/Vite frontend**. Users upload files to generate unique, shareable download links.  

---

## **Features**  
- Instant file uploads (drag & drop or browser)  
- Unique, expiring share links  
- No authentication required  
- Lightweight Go backend  

---

## **API Reference**  
| Endpoint       | Method | Description                |  
|----------------|--------|----------------------------|  
| `/upload`      | POST   | Uploads a file             |  
| `/download/:id`| GET    | Downloads a file by ID     |  
| `/files/:id`   | DELETE | Removes a file (optional)  |  

---

## **Tech Stack**  
- **Frontend**: React, TypeScript, TailwindCSS  
- **Backend**: Go (net/http)  
- **Tooling**: Vite, ESLint  

---
