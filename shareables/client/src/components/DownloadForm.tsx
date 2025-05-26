import React, { useState } from 'react';

interface DownloadFormProps {
  onDownload: (id: string, password?: string) => Promise<void>;
}

const DownloadForm: React.FC<DownloadFormProps> = ({ onDownload }) => {
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [requiresPassword, setRequiresPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onDownload(id, requiresPassword ? password : undefined);
  };

  return (
    <div className="max-w-md mx-auto p-6 bg-white rounded-lg shadow-md">
      <form onSubmit={handleSubmit}>
        <div className="mb-4">
          <label htmlFor="id" className="block text-sm font-medium text-gray-700">
            Shareable ID
          </label>
          <input
            type="text"
            id="id"
            value={id}
            onChange={(e) => setId(e.target.value)}
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
            required
          />
        </div>

        <div className="flex items-center mb-4">
          <input
            type="checkbox"
            id="has-password"
            checked={requiresPassword}
            onChange={(e) => setRequiresPassword(e.target.checked)}
            className="mr-2"
          />
          <label htmlFor="has-password">Requires password</label>
        </div>

        {requiresPassword && (
          <div className="mb-4">
            <label htmlFor="password" className="block text-sm font-medium text-gray-700">
              Password
            </label>
            <input
              type="password"
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
              required={requiresPassword}
            />
          </div>
        )}

        <button
          type="submit"
          className="w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
        >
          Download
        </button>
      </form>
    </div>
  );
};

export default DownloadForm;