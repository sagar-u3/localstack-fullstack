import React, { useState, useEffect } from 'react';
import { s3 } from '../aws-config';

const S3BucketDetails = ({ resourceId, onBack }) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editingConfig, setEditingConfig] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [details, setDetails] = useState({});

  const fetchBucketDetails = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const [objectsData, versioningData] = await Promise.all([
        s3.listObjectsV2({ Bucket: resourceId }).promise(),
        s3.getBucketVersioning({ Bucket: resourceId }).promise().catch(() => ({ Status: 'Disabled' }))
      ]);
      
      setItems(objectsData.Contents || []);
      setDetails({ Versioning: versioningData });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const updateS3Config = async (config) => {
    try {
      setConfigLoading(true);
      
      if (config.versioning !== undefined) {
        await s3.putBucketVersioning({
          Bucket: resourceId,
          VersioningConfiguration: { Status: config.versioning ? 'Enabled' : 'Suspended' }
        }).promise();
      }
      
      if (config.publicRead !== undefined) {
        const policy = config.publicRead ? {
          Version: '2012-10-17',
          Statement: [{
            Sid: 'PublicReadGetObject',
            Effect: 'Allow',
            Principal: '*',
            Action: 's3:GetObject',
            Resource: `arn:aws:s3:::${resourceId}/*`
          }]
        } : null;
        
        if (policy) {
          await s3.putBucketPolicy({ Bucket: resourceId, Policy: JSON.stringify(policy) }).promise();
        } else {
          try {
            await s3.deleteBucketPolicy({ Bucket: resourceId }).promise();
          } catch (e) {
            // Policy might not exist, ignore
          }
        }
      }
      
      alert('S3 configuration updated!');
      setEditingConfig(false);
      fetchBucketDetails();
    } catch (err) {
      alert('Error updating S3 config: ' + err.message);
    } finally {
      setConfigLoading(false);
    }
  };

  const uploadS3Object = async (file) => {
    try {
      setUploadingFile(true);
      const params = {
        Bucket: resourceId,
        Key: file.name,
        Body: file,
        ContentType: file.type
      };
      await s3.upload(params).promise();
      alert('File uploaded successfully!');
      fetchBucketDetails();
    } catch (err) {
      alert('Error uploading file: ' + err.message);
    } finally {
      setUploadingFile(false);
    }
  };

  const deleteS3Object = async (key) => {
    try {
      await s3.deleteObject({ Bucket: resourceId, Key: key }).promise();
      alert('Object deleted successfully!');
      fetchBucketDetails();
    } catch (err) {
      alert('Error deleting object: ' + err.message);
    }
  };

  useEffect(() => {
    fetchBucketDetails();
  }, [resourceId]);

  if (loading) {
    return <p>Loading bucket details...</p>;
  }

  if (error) {
    return (
      <div className="card" style={{ borderLeft: '4px solid #ef4444' }}>
        <p style={{ color: '#ef4444' }}>Error: {error}</p>
      </div>
    );
  }

  return (
    <div className="grid">
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>Bucket Configuration</h3>
          {!editingConfig && (
            <button className="btn btn-outline" onClick={() => setEditingConfig(true)}>Edit</button>
          )}
        </div>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-muted)' }}>Region:</span>
            <span className="tag">ap-south-1</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-muted)' }}>Objects Count:</span>
            <span>{items.length}</span>
          </div>
          
          {editingConfig ? (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input 
                    type="checkbox" 
                    defaultChecked={details.Versioning?.Status === 'Enabled'}
                    onChange={(e) => setDetails({ ...details, Versioning: { Status: e.target.checked ? 'Enabled' : 'Suspended' } })}
                  />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Enable Versioning</span>
                </label>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input 
                    type="checkbox" 
                    defaultChecked={false}
                    onChange={(e) => setDetails({ ...details, PublicRead: e.target.checked })}
                  />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Public Read Access</span>
                </label>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Versioning:</span>
                <span className={`tag ${details.Versioning?.Status === 'Enabled' ? 'tag-success' : ''}`}>
                  {details.Versioning?.Status || 'Disabled'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Public Access:</span>
                <span className="tag tag-danger">Disabled</span>
              </div>
            </>
          )}
        </div>
        
        {editingConfig && (
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
            <button className="btn btn-outline" onClick={() => { setEditingConfig(false); fetchBucketDetails(); }}>Cancel</button>
            <button className="btn btn-primary" disabled={configLoading} onClick={() => updateS3Config({
              versioning: details.Versioning?.Status === 'Enabled',
              publicRead: details.PublicRead
            })}>
              {configLoading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
      
      <div className="card">
        <h3>Upload Object</h3>
        <div style={{ marginTop: '1rem' }}>
          <input 
            type="file" 
            className="input" 
            onChange={(e) => e.target.files[0] && uploadS3Object(e.target.files[0])}
            disabled={uploadingFile}
          />
          {uploadingFile && (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginTop: '0.5rem' }}>Uploading...</p>
          )}
        </div>
      </div>
      
      <div className="card" style={{ gridColumn: 'span 2' }}>
        <h3>Objects in Bucket ({items.length})</h3>
        <table style={{ marginTop: '1rem' }}>
          <thead>
            <tr>
              <th>Key</th>
              <th>Size (bytes)</th>
              <th>Last Modified</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((obj) => (
              <tr key={obj.Key}>
                <td style={{ fontFamily: 'monospace', fontSize: '0.875rem' }}>{obj.Key}</td>
                <td>{obj.Size}</td>
                <td>{new Date(obj.LastModified).toLocaleString()}</td>
                <td>
                  <button 
                    className="btn btn-outline" 
                    style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', color: '#ef4444' }}
                    onClick={() => deleteS3Object(obj.Key)}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan="4" style={{ textAlign: 'center' }}>Bucket is empty</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default S3BucketDetails;
