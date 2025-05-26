import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import DownloadForm from '../components/DownloadForm';
import useFileUpload from '../hooks/useFileUpload';

const DownloadPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [isProtected, setIsProtected] = useState(false);
  const { downloadFile } = useFileUpload();
  const navigate = useNavigate();

  useEffect(() => {
    if (id) {
      setIsProtected(false);
    }
  }, [id]);

  const handleDownload = async (downloadId: string, password?: string) => {
    try {
      await downloadFile(downloadId, password);
    } catch (error) {
      console.error('Download error:', error);
      // Handle error (e.g., show error message)
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 py-12 px-4 sm:px-6 lg:px-8">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Download Files</h1>
        <p className="mt-2 text-lg text-gray-600">
          {id ? `Shareable ID: ${id}` : 'Enter a shareable ID to download files'}
        </p>
      </div>
      <DownloadForm onDownload={handleDownload} />
      <div className="mt-4 text-center">
        <button
          onClick={() => navigate('/')}
          className="text-blue-600 hover:text-blue-800"
        >
          ← Back to upload
        </button>
      </div>
    </div>
  );
};

export default DownloadPage;