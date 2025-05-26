import React from 'react';
import FileUpload from '../components/FileUpload';
import useFileUpload from '../hooks/useFileUpload';
import { useNavigate } from 'react-router-dom';

const UploadPage: React.FC = () => {
  const { uploadProgress, isUploading, uploadFiles } = useFileUpload();
  const navigate = useNavigate();

  const handleUpload = async (files: File[], password?: string, expiry?: string) => {
    const id = await uploadFiles(files, { password, expiry });
    if (id) {
      navigate(`/download/${id}`);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 py-12 px-4 sm:px-6 lg:px-8">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Shareables</h1>
        <p className="mt-2 text-lg text-gray-600">Upload and share files securely</p>
      </div>
      <FileUpload
        onUpload={handleUpload}
        uploadProgress={uploadProgress}
        isUploading={isUploading}
      />
    </div>
  );
};

export default UploadPage;