import React, { useState, useEffect } from 'react';
import { sqs } from '../aws-config';

const SQSManager = ({ onViewDetails }) => {
  const [queues, setQueues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [newQueueName, setNewQueueName] = useState('');

  const fetchQueues = async () => {
    try {
      setLoading(true);
      const data = await sqs.listQueues().promise();
      console.log('SQS ListQueues raw data:', data);
      setQueues(data.QueueUrls || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const createQueue = async (e) => {
    e.preventDefault();
    if (!newQueueName) return;
    try {
      await sqs.createQueue({ QueueName: newQueueName }).promise();
      setNewQueueName('');
      fetchQueues();
    } catch (err) {
      alert('Error creating queue: ' + err.message);
    }
  };

  const deleteQueue = async (url) => {
    if (!window.confirm(`Delete queue ${url}?`)) return;
    try {
      await sqs.deleteQueue({ QueueUrl: url }).promise();
      fetchQueues();
    } catch (err) {
      alert('Error deleting queue: ' + err.message);
    }
  };

  const purgeQueue = async (url) => {
    if (!window.confirm(`Purge queue ${url}?`)) return;
    try {
      await sqs.purgeQueue({ QueueUrl: url }).promise();
      alert('Queue purged');
    } catch (err) {
      alert('Error purging queue: ' + err.message);
    }
  };

  useEffect(() => {
    fetchQueues();
  }, []);

  return (
    <div className="manager">
      <div className="card">
        <h2>SQS Queues</h2>
        <form onSubmit={createQueue} style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
          <input
            type="text"
            placeholder="New queue name"
            value={newQueueName}
            onChange={(e) => setNewQueueName(e.target.value)}
            style={{ flex: 1, padding: '0.5rem', borderRadius: '0.5rem', background: 'var(--glass)', border: '1px solid var(--border)', color: 'white' }}
          />
          <button type="submit" className="btn btn-primary">Create</button>
        </form>

        {loading ? (
          <p>Loading queues...</p>
        ) : error ? (
          <p style={{ color: '#ef4444' }}>Error: {error}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Queue URL</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {queues.map((url) => (
                <tr key={url}>
                  <td>{url.split('/').pop()}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button className="btn btn-outline" onClick={() => onViewDetails(url)}>Details</button>
                      <button className="btn btn-outline" onClick={() => purgeQueue(url)}>Purge</button>
                      <button className="btn btn-outline" style={{ color: '#ef4444' }} onClick={() => deleteQueue(url)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
              {queues.length === 0 && (
                <tr>
                  <td colSpan="2" style={{ textAlign: 'center' }}>No queues found</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default SQSManager;
