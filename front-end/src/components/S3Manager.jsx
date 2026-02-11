import React, { useState, useEffect } from 'react';
import { s3 } from '../aws-config';

const S3Manager = ({ onViewDetails }) => {
  const [buckets, setBuckets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [newBucketName, setNewBucketName] = useState('');

  const fetchBuckets = async () => {
    try {
      setLoading(true);
      const data = await s3.listBuckets().promise();
      console.log('S3 ListBuckets raw data:', data);
      setBuckets(data.Buckets || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const createBucket = async (e) => {
    e.preventDefault();
    if (!newBucketName) return;
    try {
      await s3.createBucket({ Bucket: newBucketName }).promise();
      setNewBucketName('');
      fetchBuckets();
    } catch (err) {
      alert('Error creating bucket: ' + err.message);
    }
  };

  const deleteBucket = async (name) => {
    if (!window.confirm(`Delete bucket ${name}?`)) return;
    try {
      await s3.deleteBucket({ Bucket: name }).promise();
      fetchBuckets();
    } catch (err) {
      alert('Error deleting bucket: ' + err.message);
    }
  };

  useEffect(() => {
    fetchBuckets();
  }, []);

  return (
    <div className="manager">
      <div className="card">
        <h2>S3 Buckets</h2>
        <form onSubmit={createBucket} style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
          <input
            type="text"
            placeholder="New bucket name"
            value={newBucketName}
            onChange={(e) => setNewBucketName(e.target.value)}
            style={{ flex: 1, padding: '0.5rem', borderRadius: '0.5rem', background: 'var(--glass)', border: '1px solid var(--border)', color: 'white' }}
          />
          <button type="submit" className="btn btn-primary">Create</button>
        </form>

        {loading ? (
          <p>Loading buckets...</p>
        ) : error ? (
          <p style={{ color: '#ef4444' }}>Error: {error}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Bucket Name</th>
                <th>Creation Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map((bucket) => (
                <tr key={bucket.Name}>
                  <td>{bucket.Name}</td>
                  <td>{new Date(bucket.CreationDate).toLocaleString()}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button className="btn btn-outline" onClick={() => onViewDetails(bucket.Name)}>Details</button>
                      <button className="btn btn-outline" style={{ color: '#ef4444' }} onClick={() => deleteBucket(bucket.Name)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
              {buckets.length === 0 && (
                <tr>
                  <td colSpan="3" style={{ textAlign: 'center' }}>No buckets found</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default S3Manager;
