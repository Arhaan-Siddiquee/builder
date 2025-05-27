import React, { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import type { FileWithPath } from 'react-dropzone';
import ProgressBar from './ProgressBar';

interface FileUploadProps {
  onUpload: (files: FileWithPath[], password?: string, expiry?: string) => Promise<void>;
  uploadProgress: number;
  isUploading: boolean;
}

const FileUpload: React.FC<FileUploadProps> = ({ onUpload, uploadProgress, isUploading }) => {
  const [files, setFiles] = useState<FileWithPath[]>([]);
  const [password, setPassword] = useState('');
  const [expiry, setExpiry] = useState('7d');
  const [requiresPassword, setRequiresPassword] = useState(false);

  const onDrop = useCallback((acceptedFiles: FileWithPath[]) => {
    setFiles(acceptedFiles);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpload(files, requiresPassword ? password : undefined, expiry);
  };

  return (
    <div className="max-w-md mx-auto p-6 bg-white rounded-lg shadow-md">
      <form onSubmit={handleSubmit}>
        <div
          {...getRootProps()}
          className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer ${
            isDragActive ? 'border-blue-500 bg-blue-50' : 'border-gray-300'
          }`}
        >
          <input {...getInputProps()} />
          {files.length > 0 ? (
            <div>
              <p>Selected files:</p>
              <ul className="mt-2">
                {files.map((file) => (
                  <li key={file.name} className="text-sm text-gray-600">
                    {file.name} - {(file.size / 1024 / 1024).toFixed(2)} MB
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p>{isDragActive ? 'Drop the files here' : 'Drag & drop files here, or click to select files'}</p>
          )}
        </div>

        <div className="mt-4 space-y-4">
          <div className="flex items-center">
            <input
              type="checkbox"
              id="password-protect"
              checked={requiresPassword}
              onChange={(e) => setRequiresPassword(e.target.checked)}
              className="mr-2"
            />
            <label htmlFor="password-protect">Password protect</label>
          </div>

          {requiresPassword && (
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                Password
              </label>
              <input
                type="password"
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
              />
            </div>
          )}

          <div>
            <label htmlFor="expiry" className="block text-sm font-medium text-gray-700">
              Expires after
            </label>
            <select
              id="expiry"
              value={expiry}
              onChange={(e) => setExpiry(e.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
            >
              <option value="1h">1 hour</option>
              <option value="1d">1 day</option>
              <option value="7d">7 days</option>
              <option value="30d">30 days</option>
            </select>
          </div>
        </div>

        {isUploading && (
          <div className="mt-4">
            <ProgressBar progress={uploadProgress} />
            <p className="text-sm text-gray-600 mt-1">Uploading... {uploadProgress}%</p>
          </div>
        )}

        <button
          type="submit"
          disabled={files.length === 0 || isUploading}
          className={`mt-4 w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white ${
            files.length === 0 || isUploading
              ? 'bg-gray-400 cursor-not-allowed'
              : 'bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500'
          }`}
        >
          {isUploading ? 'Uploading...' : 'Upload Files'}
        </button>
      </form>
    </div>
  );
};

export default FileUpload;