import { useState } from 'react';
import axios from 'axios';

interface UploadOptions {
  password?: string;
  expiry?: string;
}

interface UseFileUploadResult {
  uploadProgress: number;
  isUploading: boolean;
  uploadFiles: (files: File[], options?: UploadOptions) => Promise<string | null>;
  downloadFile: (id: string, password?: string) => Promise<void>;
}

const useFileUpload = (): UseFileUploadResult => {
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  const uploadFiles = async (files: File[], options?: UploadOptions): Promise<string | null> => {
    setIsUploading(true);
    setUploadProgress(0);

    try {
      const formData = new FormData();
      files.forEach((file) => {
        formData.append('files', file);
      });

      if (options?.password) {
        formData.append('password', options.password);
      }
      if (options?.expiry) {
        formData.append('expiry', options.expiry);
      }

      const response = await axios.post('/api/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percentCompleted = Math.round(
              (progressEvent.loaded * 100) / progressEvent.total
            );
            setUploadProgress(percentCompleted);
          }
        },
      });

      return response.data.id;
    } catch (error) {
      console.error('Upload failed:', error);
      return null;
    } finally {
      setIsUploading(false);
    }
  };

  const downloadFile = async (id: string, password?: string) => {
    try {
      const response = await axios.get(`/api/download/${id}`, {
        params: { password },
        responseType: 'blob',
      });

      // Create a download link and trigger it
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      const contentDisposition = response.headers['content-disposition'];
      let filename = 'download';
      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename="?(.+)"?/);
        if (filenameMatch && filenameMatch.length === 2) {
          filename = filenameMatch[1];
        }
      }
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error('Download failed:', error);
      throw error;
    }
  };

  return {
    uploadProgress,
    isUploading,
    uploadFiles,
    downloadFile,
  };
};

export default useFileUpload;