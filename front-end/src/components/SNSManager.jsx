import React, { useState, useEffect } from 'react';
import { sns } from '../aws-config';

const SNSManager = () => {
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [newTopicName, setNewTopicName] = useState('');

  const fetchTopics = async () => {
    try {
      setLoading(true);
      const data = await sns.listTopics().promise();
      setTopics(data.Topics || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const createTopic = async (e) => {
    e.preventDefault();
    if (!newTopicName) return;
    try {
      await sns.createTopic({ Name: newTopicName }).promise();
      setNewTopicName('');
      fetchTopics();
    } catch (err) {
      alert('Error creating topic: ' + err.message);
    }
  };

  const deleteTopic = async (arn) => {
    if (!window.confirm(`Delete topic ${arn}?`)) return;
    try {
      await sns.deleteTopic({ TopicArn: arn }).promise();
      fetchTopics();
    } catch (err) {
      alert('Error deleting topic: ' + err.message);
    }
  };

  useEffect(() => {
    fetchTopics();
  }, []);

  return (
    <div className="manager">
      <div className="card">
        <h2>SNS Topics</h2>
        <form onSubmit={createTopic} style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
          <input
            type="text"
            placeholder="New topic name"
            value={newTopicName}
            onChange={(e) => setNewTopicName(e.target.value)}
            style={{ flex: 1, padding: '0.5rem', borderRadius: '0.5rem', background: 'var(--glass)', border: '1px solid var(--border)', color: 'white' }}
          />
          <button type="submit" className="btn btn-primary">Create</button>
        </form>

        {loading ? (
          <p>Loading topics...</p>
        ) : error ? (
          <p style={{ color: '#ef4444' }}>Error: {error}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Topic ARN</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {topics.map((topic) => (
                <tr key={topic.TopicArn}>
                  <td>{topic.TopicArn.split(':').pop()}</td>
                  <td>
                    <button className="btn btn-outline" style={{ color: '#ef4444' }} onClick={() => deleteTopic(topic.TopicArn)}>Delete</button>
                  </td>
                </tr>
              ))}
              {topics.length === 0 && (
                <tr>
                  <td colSpan="2" style={{ textAlign: 'center' }}>No topics found</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default SNSManager;
