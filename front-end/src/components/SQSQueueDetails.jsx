import React, { useState, useEffect } from 'react';
import { sqs, lambda } from '../aws-config';

const SQSQueueDetails = ({ resourceId, onBack }) => {
  const [details, setDetails] = useState({});
  const [queueMessages, setQueueMessages] = useState([]);
  const [fetchingMessages, setFetchingMessages] = useState(false);
  const [autoRefreshMessages, setAutoRefreshMessages] = useState(true);
  const [editingConfig, setEditingConfig] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);
  const [mappings, setMappings] = useState([]);
  const [allFunctions, setAllFunctions] = useState([]);
  const [selectedFunction, setSelectedFunction] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchQueueDetails = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const data = await sqs.getQueueAttributes({
        QueueUrl: resourceId,
        AttributeNames: ['All']
      }).promise();
      
      setDetails(data.Attributes);
      fetchQueueMessages();
      fetchMappings(data.Attributes.QueueArn);
      fetchFiles();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchQueueMessages = async () => {
    try {
      setFetchingMessages(true);
      const data = await sqs.receiveMessage({
        QueueUrl: resourceId,
        MaxNumberOfMessages: 10,
        WaitTimeSeconds: 2,
        AttributeNames: ['All'],
        MessageAttributeNames: ['All']
      }).promise();
      
      setQueueMessages(data.Messages || []);
    } catch (err) {
      console.error('Error fetching queue messages:', err);
      setQueueMessages([]);
    } finally {
      setFetchingMessages(false);
    }
  };

  const fetchFiles = async () => {
    try {
      const data = await lambda.listFunctions().promise();
      setAllFunctions(data.Functions || []);
    } catch (err) {
      console.error('Error fetching functions:', err);
    }
  };

  const fetchMappings = async (arn) => {
    try {
      const targetArn = arn || resourceId;
      const data = await lambda.listEventSourceMappings({ EventSourceArn: targetArn }).promise();
      setMappings(data.EventSourceMappings || []);
    } catch (err) {
      console.error('Error fetching mappings:', err);
      if (resourceId.startsWith('http') && !arn) {
        const queueName = resourceId.split('/').pop();
        const fallbackArn = `arn:aws:sqs:ap-south-1:000000000000:${queueName}`;
        try {
          const data = await lambda.listEventSourceMappings({ EventSourceArn: fallbackArn }).promise();
          setMappings(data.EventSourceMappings || []);
        } catch (e2) {
          console.error('Error fetching mappings with fallback ARN:', e2);
        }
      }
    }
  };

  const updateSQSConfig = async (config) => {
    try {
      setConfigLoading(true);
      const attributes = {};
      
      if (config.visibilityTimeout !== undefined) {
        attributes.VisibilityTimeout = config.visibilityTimeout.toString();
      }
      if (config.messageRetentionPeriod !== undefined) {
        attributes.MessageRetentionPeriod = config.messageRetentionPeriod.toString();
      }
      if (config.deliveryDelay !== undefined) {
        attributes.DelaySeconds = config.deliveryDelay.toString();
      }
      if (config.maxMessageSize !== undefined) {
        attributes.MaximumMessageSize = config.maxMessageSize.toString();
      }
      if (config.receiveMessageWaitTime !== undefined) {
        attributes.ReceiveMessageWaitTimeSeconds = config.receiveMessageWaitTime.toString();
      }
      
      if (Object.keys(attributes).length > 0) {
        await sqs.setQueueAttributes({
          QueueUrl: resourceId,
          Attributes: attributes
        }).promise();
      }
      
      alert('SQS configuration updated!');
      setEditingConfig(false);
      fetchQueueDetails();
    } catch (err) {
      alert('Error updating SQS config: ' + err.message);
    } finally {
      setConfigLoading(false);
    }
  };

  const deleteMessage = async (receiptHandle) => {
    try {
      await sqs.deleteMessage({
        QueueUrl: resourceId,
        ReceiptHandle: receiptHandle
      }).promise();
      fetchQueueMessages();
      fetchQueueDetails();
    } catch (err) {
      alert('Error deleting message: ' + err.message);
    }
  };

  const purgeQueue = async () => {
    if (confirm('Are you sure you want to purge all messages from this queue? This action cannot be undone.')) {
      try {
        await sqs.purgeQueue({ QueueUrl: resourceId }).promise();
        alert('Queue purged successfully!');
        fetchQueueMessages();
        fetchQueueDetails();
      } catch (err) {
        alert('Error purging queue: ' + err.message);
      }
    }
  };

  useEffect(() => {
    fetchQueueDetails();
  }, [resourceId]);

  useEffect(() => {
    if (autoRefreshMessages) {
      const interval = setInterval(() => {
        fetchQueueMessages();
      }, 5000);

      return () => clearInterval(interval);
    }
  }, [resourceId, autoRefreshMessages]);

  if (loading) {
    return <p>Loading queue details...</p>;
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
          <h3>Queue Configuration</h3>
          {!editingConfig && (
            <button className="btn btn-outline" onClick={() => setEditingConfig(true)}>Edit</button>
          )}
        </div>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-muted)' }}>Messages Visible:</span>
            <span style={{ fontWeight: 'bold' }}>{details.ApproximateNumberOfMessages}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-muted)' }}>Messages Delayed:</span>
            <span>{details.ApproximateNumberOfMessagesDelayed}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-muted)' }}>Messages Not Visible:</span>
            <span>{details.ApproximateNumberOfMessagesNotVisible}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-muted)' }}>Created:</span>
            <span>{new Date(parseInt(details.CreatedTimestamp) * 1000).toLocaleString()}</span>
          </div>
          
          {editingConfig ? (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Visibility Timeout (seconds):</span>
                <input 
                  type="number" 
                  className="input" 
                  defaultValue={details.VisibilityTimeout}
                  onBlur={(e) => setDetails({ ...details, VisibilityTimeout: parseInt(e.target.value) })}
                  min="0"
                  max="43200"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Message Retention (seconds):</span>
                <input 
                  type="number" 
                  className="input" 
                  defaultValue={details.MessageRetentionPeriod}
                  onBlur={(e) => setDetails({ ...details, MessageRetentionPeriod: parseInt(e.target.value) })}
                  min="60"
                  max="1209600"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Delivery Delay (seconds):</span>
                <input 
                  type="number" 
                  className="input" 
                  defaultValue={details.DelaySeconds}
                  onBlur={(e) => setDetails({ ...details, DelaySeconds: parseInt(e.target.value) })}
                  min="0"
                  max="900"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Max Message Size (bytes):</span>
                <input 
                  type="number" 
                  className="input" 
                  defaultValue={details.MaximumMessageSize}
                  onBlur={(e) => setDetails({ ...details, MaximumMessageSize: parseInt(e.target.value) })}
                  min="1024"
                  max="262144"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Receive Message Wait Time (seconds):</span>
                <input 
                  type="number" 
                  className="input" 
                  defaultValue={details.ReceiveMessageWaitTimeSeconds}
                  onBlur={(e) => setDetails({ ...details, ReceiveMessageWaitTimeSeconds: parseInt(e.target.value) })}
                  min="0"
                  max="20"
                />
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Visibility Timeout:</span>
                <span>{details.VisibilityTimeout}s</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Message Retention:</span>
                <span>{Math.floor(details.MessageRetentionPeriod / 86400)} days</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Delivery Delay:</span>
                <span>{details.DelaySeconds}s</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Max Message Size:</span>
                <span>{details.MaximumMessageSize} bytes</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Receive Wait Time:</span>
                <span>{details.ReceiveMessageWaitTimeSeconds}s</span>
              </div>
            </>
          )}
        </div>
        
        {editingConfig && (
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
            <button className="btn btn-outline" onClick={() => { setEditingConfig(false); fetchQueueDetails(); }}>Cancel</button>
            <button className="btn btn-primary" disabled={configLoading} onClick={() => updateSQSConfig({
              visibilityTimeout: details.VisibilityTimeout,
              messageRetentionPeriod: details.MessageRetentionPeriod,
              deliveryDelay: details.DelaySeconds,
              maxMessageSize: details.MaximumMessageSize,
              receiveMessageWaitTime: details.ReceiveMessageWaitTimeSeconds
            })}>
              {configLoading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
      
      <div className="card">
        <h3>Send Test Message</h3>
        <textarea 
          id="sqsMessageBody"
          className="input" 
          style={{ height: '80px', marginBottom: '1rem', fontFamily: 'monospace' }}
          defaultValue='{ "key": "value" }'
          placeholder="Enter message body (JSON or text)"
        />
        <button 
          className="btn btn-primary" 
          style={{ width: '100%' }}
          onClick={async () => {
            try {
              const messageBody = document.getElementById('sqsMessageBody').value;
              await sqs.sendMessage({
                QueueUrl: resourceId,
                MessageBody: messageBody
              }).promise();
              alert('Message sent!');
              document.getElementById('sqsMessageBody').value = '{ "key": "value" }';
              fetchQueueDetails();
              fetchQueueMessages();
            } catch (e) {
              alert('Error: ' + e.message);
            }
          }}
        >
          Send Message
        </button>
      </div>

      <div className="card" style={{ gridColumn: 'span 2' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3>Queue Messages ({queueMessages.length})</h3>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button 
              className={`btn ${autoRefreshMessages ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setAutoRefreshMessages(!autoRefreshMessages)}
            >
              {autoRefreshMessages ? 'Auto-Refresh ON' : 'Auto-Refresh OFF'}
            </button>
            <button 
              className="btn btn-outline" 
              onClick={fetchQueueMessages}
              disabled={fetchingMessages}
            >
              {fetchingMessages ? 'Refreshing...' : 'Refresh'}
            </button>
            <button 
              className="btn btn-outline" 
              style={{ color: '#ef4444' }}
              onClick={purgeQueue}
              disabled={parseInt(details.ApproximateNumberOfMessages || 0) === 0}
            >
              Purge Queue
            </button>
          </div>
        </div>
        <div style={{ 
          backgroundColor: '#1a1a1a', 
          borderRadius: '4px', 
          padding: '1rem', 
          maxHeight: '400px', 
          overflow: 'auto',
          fontFamily: 'monospace',
          fontSize: '0.8125rem'
        }}>
          {queueMessages.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {queueMessages.map((msg, idx) => (
                <div key={msg.MessageId} style={{ 
                  border: '1px solid #333', 
                  borderRadius: '4px', 
                  padding: '1rem',
                  backgroundColor: '#252525'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      <span style={{ color: 'var(--primary)', fontSize: '0.75rem' }}>ID: {msg.MessageId}</span>
                      {msg.Attributes && msg.Attributes.SentTimestamp && (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                          Sent: {new Date(parseInt(msg.Attributes.SentTimestamp)).toLocaleString()}
                        </span>
                      )}
                    </div>
                    <button 
                      className="btn btn-outline" 
                      style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', color: '#ef4444' }}
                      onClick={() => deleteMessage(msg.ReceiptHandle)}
                    >
                      Delete
                    </button>
                  </div>
                  <div style={{ 
                    color: '#e4e4e7', 
                    whiteSpace: 'pre-wrap', 
                    wordBreak: 'break-all',
                    backgroundColor: '#1a1a1a',
                    padding: '0.5rem',
                    borderRadius: '2px',
                    borderLeft: '3px solid var(--primary)'
                  }}>
                    {msg.Body}
                  </div>
                  {msg.MessageAttributes && Object.keys(msg.MessageAttributes).length > 0 && (
                    <div style={{ marginTop: '0.5rem', fontSize: '0.75rem' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Attributes: </span>
                      <span style={{ color: '#e4e4e7' }}>
                        {JSON.stringify(msg.MessageAttributes, null, 2)}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>No messages in queue</p>
          )}
        </div>
      </div>

      <div className="card" style={{ gridColumn: 'span 2' }}>
        <h3>Lambda Triggers (Event Source Mappings)</h3>
        <div style={{ marginTop: '1rem' }}>
          {mappings.length > 0 ? (
            <table style={{ marginBottom: '1.5rem' }}>
              <thead>
                <tr>
                  <th>Function ARN</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {mappings.map((m) => (
                  <tr key={m.UUID}>
                    <td style={{ fontSize: '0.8rem' }}>{m.FunctionArn.split(':').pop()}</td>
                    <td><span className="tag">{m.State}</span></td>
                    <td>
                      <button 
                        className="btn btn-outline" 
                        style={{ color: '#ef4444' }}
                        onClick={async () => {
                          try {
                            await lambda.deleteEventSourceMapping({ UUID: m.UUID }).promise();
                            alert('Trigger deleted!');
                            fetchMappings();
                          } catch (e) {
                            alert('Error: ' + e.message);
                          }
                        }}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem' }}>No Lambda triggers found for this queue.</p>
          )}

          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.5rem' }}>
            <h4>Add New Trigger</h4>
            <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
              <select 
                className="input" 
                style={{ flex: 1 }}
                value={selectedFunction}
                onChange={(e) => setSelectedFunction(e.target.value)}
              >
                <option value="">Select a Function</option>
                {allFunctions.map(fn => (
                  <option key={fn.FunctionArn} value={fn.FunctionArn}>{fn.FunctionName}</option>
                ))}
              </select>
              <button 
                className="btn btn-primary"
                disabled={!selectedFunction}
                onClick={async () => {
                  try {
                    const arn = details.QueueArn || `arn:aws:sqs:ap-south-1:000000000000:${resourceId.split('/').pop()}`;
                    
                    await lambda.createEventSourceMapping({
                      EventSourceArn: arn,
                      FunctionName: selectedFunction,
                      Enabled: true,
                      BatchSize: 10
                    }).promise();
                    
                    alert('Trigger added successfully!');
                    setSelectedFunction('');
                    fetchMappings(arn);
                  } catch (e) {
                    alert('Error adding trigger: ' + e.message);
                  }
                }}
              >
                Add Trigger
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SQSQueueDetails;
