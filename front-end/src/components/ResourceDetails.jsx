import React, { useState, useEffect } from 'react';
import { s3, sqs, lambda, stepfunctions, cloudwatchlogs } from '../aws-config';
import JSZip from 'jszip';

const ResourceDetails = ({ type, resourceId, onBack }) => {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updatingCode, setUpdatingCode] = useState(false);
  const [fetchingSource, setFetchingSource] = useState(false);
  const [error, setError] = useState(null);
  const [items, setItems] = useState([]);
  const [updateZipFile, setUpdateZipFile] = useState(null);
  const [sourceFiles, setSourceFiles] = useState({});
  const [selectedFileName, setSelectedFileName] = useState('');
  const [selectedFileContent, setSelectedFileContent] = useState('');
  const [mappings, setMappings] = useState([]);
  const [allFunctions, setAllFunctions] = useState([]);
  const [selectedFunction, setSelectedFunction] = useState('');
  const [logs, setLogs] = useState([]);
  const [fetchingLogs, setFetchingLogs] = useState(false);
  const [autoRefreshLogs, setAutoRefreshLogs] = useState(true);
  const [lastLogTimestamp, setLastLogTimestamp] = useState(null);
  const [queueMessages, setQueueMessages] = useState([]);
  const [fetchingMessages, setFetchingMessages] = useState(false);
  const [autoRefreshMessages, setAutoRefreshMessages] = useState(true);
  const [editingConfig, setEditingConfig] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);
  const [s3Objects, setS3Objects] = useState([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [stepFunctionExecutions, setStepFunctionExecutions] = useState([]);
  const [editingEnv, setEditingEnv] = useState(false);
  const [envParams, setEnvParams] = useState({});
  const [saveLoading, setSaveLoading] = useState(false);

  const fetchSource = async (location) => {
    try {
      setFetchingSource(true);
      const response = await fetch(location);
      const arrayBuffer = await response.arrayBuffer();
      const zip = await JSZip.loadAsync(arrayBuffer);
      setSourceFiles(zip.files);
      
      // Auto-select lambda_function.py or index.js, then fallback to first file
      const files = Object.keys(zip.files);
      const priorityFiles = ['lambda_function.py', 'index.js', 'handler.js', 'main.py'];
      const defaultFile = priorityFiles.find(name => files.includes(name)) || 
                         files.find(name => !zip.files[name].dir);
      
      if (defaultFile) {
        handleFileSelect(defaultFile, zip.files[defaultFile]);
      }
    } catch (err) {
      console.error('Error fetching source:', err);
    } finally {
      setFetchingSource(false);
    }
  };

  const handleFileSelect = async (name, fileObj) => {
    setSelectedFileName(name);
    try {
      const content = await fileObj.async('string');
      setSelectedFileContent(content);
    } catch (err) {
      setSelectedFileContent('Error reading file: ' + err.message);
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
      // Fallback construction if needed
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

  const deleteMessage = async (receiptHandle) => {
    try {
      await sqs.deleteMessage({
        QueueUrl: resourceId,
        ReceiptHandle: receiptHandle
      }).promise();
      fetchQueueMessages();
      fetchDetails();
    } catch (err) {
      alert('Error deleting message: ' + err.message);
    }
  };

  const updateS3Config = async (config) => {
    try {
      setConfigLoading(true);
      // S3 bucket configuration updates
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
      fetchDetails();
    } catch (err) {
      alert('Error updating S3 config: ' + err.message);
    } finally {
      setConfigLoading(false);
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
      fetchDetails();
    } catch (err) {
      alert('Error updating SQS config: ' + err.message);
    } finally {
      setConfigLoading(false);
    }
  };

  const updateStepFunctionConfig = async (config) => {
    try {
      setConfigLoading(true);
      // Note: Step Functions state machine definitions are immutable
      // This would require creating a new state machine
      alert('Step Functions configuration updates require creating a new state machine.');
      setEditingConfig(false);
    } catch (err) {
      alert('Error updating Step Functions config: ' + err.message);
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
      fetchDetails();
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
      fetchDetails();
    } catch (err) {
      alert('Error deleting object: ' + err.message);
    }
  };

  const startStepFunctionExecution = async (input) => {
    try {
      const params = {
        stateMachineArn: resourceId,
        input: input || '{}',
        name: `execution-${Date.now()}`
      };
      const result = await stepfunctions.startExecution(params).promise();
      alert('Execution started! ARN: ' + result.executionArn);
      fetchDetails();
    } catch (err) {
      alert('Error starting execution: ' + err.message);
    }
  };

  const purgeQueue = async () => {
    if (confirm('Are you sure you want to purge all messages from this queue? This action cannot be undone.')) {
      try {
        await sqs.purgeQueue({ QueueUrl: resourceId }).promise();
        alert('Queue purged successfully!');
        fetchQueueMessages();
        fetchDetails();
      } catch (err) {
        alert('Error purging queue: ' + err.message);
      }
    }
  };

  const fetchLogs = async () => {
    try {
      setFetchingLogs(true);
      const logGroupName = `/aws/lambda/${resourceId}`;
      const data = await cloudwatchlogs.describeLogStreams({
        logGroupName,
        orderBy: 'LastEventTime',
        descending: true,
        limit: 5
      }).promise();

      if (data.logStreams && data.logStreams.length > 0) {
        const events = await Promise.all(
          data.logStreams.slice(0, 3).map(stream => 
            cloudwatchlogs.getLogEvents({
              logGroupName,
              logStreamName: stream.logStreamName,
              limit: 20,
              startTime: lastLogTimestamp
            }).promise()
          )
        );
        const allEvents = events.flatMap(e => e.events).sort((a, b) => b.timestamp - a.timestamp);
        
        if (allEvents.length > 0) {
          const latestTimestamp = Math.max(...allEvents.map(e => e.timestamp));
          setLastLogTimestamp(latestTimestamp);
          
          if (lastLogTimestamp) {
            setLogs(prevLogs => {
              const combined = [...allEvents, ...prevLogs];
              const unique = combined.filter((event, index, self) => 
                index === self.findIndex(e => e.timestamp === event.timestamp && e.message === event.message)
              );
              return unique.sort((a, b) => b.timestamp - a.timestamp).slice(0, 100);
            });
          } else {
            setLogs(allEvents);
          }
        }
      } else {
        setLogs([]);
      }
    } catch (err) {
      console.error('Error fetching logs:', err);
      setLogs([]);
    } finally {
      setFetchingLogs(false);
    }
  };

  const fetchDetails = async () => {
    try {
      setLoading(true);
      setUpdateZipFile(null);
      setSourceFiles({});
      setSelectedFileName('');
      setSelectedFileContent('');
      setMappings([]);
      setEditingConfig(false);

      if (type === 's3') {
        const data = await s3.listObjectsV2({ Bucket: resourceId }).promise();
        setItems(data.Contents || []);
      } else if (type === 'sqs') {
        const data = await sqs.getQueueAttributes({
          QueueUrl: resourceId,
          AttributeNames: ['All']
        }).promise();
        console.log('SQS Details:', data.Attributes);
        setDetails(data.Attributes);
        fetchMappings(data.Attributes.QueueArn);
        fetchFiles();
        fetchQueueMessages();
      } else if (type === 'lambda') {
        const data = await lambda.getFunction({ FunctionName: resourceId }).promise();
        setDetails(data.Configuration);
        setEnvParams(data.Configuration.Environment?.Variables || {});
        if (data.Code && data.Code.Location) {
          fetchSource(data.Code.Location);
        }
        fetchLogs();
      } else if (type === 'stepfunctions') {
        const [desc, execs] = await Promise.all([
          stepfunctions.describeStateMachine({ stateMachineArn: resourceId }).promise(),
          stepfunctions.listExecutions({ stateMachineArn: resourceId, maxResults: 10 }).promise()
        ]);
        setDetails({ ...desc, executions: execs.executions });
      }
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const updateLambdaConfig = async (params) => {
    try {
      setSaveLoading(true);
      await lambda.updateFunctionConfiguration({
        FunctionName: resourceId,
        ...params
      }).promise();
      alert('Update successful!');
      setEditingEnv(false);
      fetchDetails();
    } catch (err) {
      alert('Update Error: ' + err.message);
    } finally {
      setSaveLoading(false);
    }
  };

  useEffect(() => {
    fetchDetails();
  }, [type, resourceId]);

  useEffect(() => {
    if (type === 'lambda' && autoRefreshLogs) {
      const interval = setInterval(() => {
        fetchLogs();
      }, 5000);

      return () => clearInterval(interval);
    }
  }, [type, resourceId, autoRefreshLogs, lastLogTimestamp]);

  useEffect(() => {
    if (type === 'sqs' && autoRefreshMessages) {
      const interval = setInterval(() => {
        fetchQueueMessages();
      }, 5000);

      return () => clearInterval(interval);
    }
  }, [type, resourceId, autoRefreshMessages]);

  return (
    <div className="details-view">
      <div style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
        <button className="btn btn-outline" onClick={onBack}>← Back</button>
        <h2>{type.toUpperCase()}: {resourceId.split('/').pop()}</h2>
      </div>

      {loading ? (
        <p>Loading details...</p>
      ) : error ? (
        <div className="card" style={{ borderLeft: '4px solid #ef4444' }}>
          <p style={{ color: '#ef4444' }}>Error: {error}</p>
        </div>
      ) : (
        <>
          {type === 's3' && (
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
                    <button className="btn btn-outline" onClick={() => { setEditingConfig(false); fetchDetails(); }}>Cancel</button>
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
          )}

          {type === 'sqs' && (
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
                    <button className="btn btn-outline" onClick={() => { setEditingConfig(false); fetchDetails(); }}>Cancel</button>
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
                      fetchDetails();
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
          )}
          {type === 'lambda' && (
            <div className="grid">
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3>Function Configuration</h3>
                  {!editingEnv && (
                    <button className="btn btn-outline" onClick={() => setEditingEnv(true)}>Edit</button>
                  )}
                </div>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Runtime:</span>
                    <span className="tag">{details.Runtime}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Handler:</span>
                    <span>{details.Handler}</span>
                  </div>
                  
                  {editingEnv ? (
                    <>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Timeout (seconds):</span>
                        <input 
                          type="number" 
                          className="input" 
                          defaultValue={details.Timeout}
                          onBlur={(e) => setDetails({ ...details, Timeout: parseInt(e.target.value) })}
                        />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Memory (MB):</span>
                        <input 
                          type="number" 
                          className="input" 
                          defaultValue={details.MemorySize}
                          onBlur={(e) => setDetails({ ...details, MemorySize: parseInt(e.target.value) })}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-muted)' }}>Timeout:</span>
                        <span>{details.Timeout}s</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-muted)' }}>Memory:</span>
                        <span>{details.MemorySize}MB</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {editingEnv && (
                <div className="card" style={{ gridColumn: 'span 2' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h3>Environment Variables</h3>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button className="btn btn-outline" onClick={() => { setEditingEnv(false); fetchDetails(); }}>Cancel</button>
                      <button className="btn btn-primary" disabled={saveLoading} onClick={() => updateLambdaConfig({
                        Timeout: details.Timeout,
                        MemorySize: details.MemorySize,
                        Environment: { Variables: envParams }
                      })}>
                        {saveLoading ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                  
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {Object.entries(envParams).map(([key, val]) => (
                      <div key={key} style={{ display: 'flex', gap: '0.5rem' }}>
                        <input 
                          type="text" 
                          className="input" 
                          style={{ flex: 1 }}
                          value={key}
                          readOnly
                        />
                        <input 
                          type="text" 
                          className="input" 
                          style={{ flex: 2 }}
                          value={val}
                          onChange={(e) => setEnvParams({ ...envParams, [key]: e.target.value })}
                        />
                        <button className="btn btn-outline" style={{ color: '#ef4444' }} onClick={() => {
                          const newParams = { ...envParams };
                          delete newParams[key];
                          setEnvParams(newParams);
                        }}>Delete</button>
                      </div>
                    ))}
                    
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
                      <input 
                        type="text" 
                        id="newEnvKey"
                        className="input" 
                        style={{ flex: 1 }}
                        placeholder="KEY"
                      />
                      <input 
                        type="text" 
                        id="newEnvValue"
                        className="input" 
                        style={{ flex: 2 }}
                        placeholder="VALUE"
                      />
                      <button className="btn btn-outline" onClick={() => {
                        const k = document.getElementById('newEnvKey').value;
                        const v = document.getElementById('newEnvValue').value;
                        if (k) {
                          setEnvParams({ ...envParams, [k]: v });
                          document.getElementById('newEnvKey').value = '';
                          document.getElementById('newEnvValue').value = '';
                        }
                      }}>Add</button>
                    </div>
                  </div>
                </div>
              )}

              {!editingEnv && details.Environment?.Variables && Object.keys(details.Environment.Variables).length > 0 && (
                <div className="card">
                  <h3>Environment Variables</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '1rem' }}>
                    {Object.entries(details.Environment.Variables).map(([key, val]) => (
                      <div key={key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem' }}>
                        <span style={{ color: 'var(--text-muted)', fontFamily: 'monospace' }}>{key}:</span>
                        <span style={{ fontFamily: 'monospace', wordBreak: 'break-all', textAlign: 'right', marginLeft: '1rem' }}>{val}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              <div className="card">
                <h3>Invoke Function</h3>
                <textarea 
                  id="lambdaPayload"
                  className="input" 
                  style={{ height: '80px', marginBottom: '1rem', fontFamily: 'monospace' }}
                  defaultValue='{ "key": "value" }'
                />
                <button 
                  className="btn btn-primary" 
                  style={{ width: '100%' }}
                  onClick={async () => {
                    try {
                      const payload = document.getElementById('lambdaPayload').value;
                      const res = await lambda.invoke({
                        FunctionName: resourceId,
                        Payload: payload
                      }).promise();
                      alert('Result: ' + res.Payload);
                      console.log('Lambda Response:', res);
                    } catch (e) {
                      alert('Invocation Error: ' + e.message);
                    }
                  }}
                >
                  Invoke Now
                </button>
              </div>

              <div className="card">
                <h3>Update Function Code</h3>
                <div style={{ marginTop: '1rem' }}>
                  <input 
                    type="file" 
                    className="input" 
                    accept=".zip"
                    onChange={(e) => setUpdateZipFile(e.target.files[0])}
                  />
                  <button 
                    className="btn btn-primary" 
                    style={{ width: '100%', marginTop: '1rem' }}
                    disabled={!updateZipFile || updatingCode}
                    onClick={async () => {
                      try {
                        setUpdatingCode(true);
                        const zipContent = await new Promise((resolve, reject) => {
                          const reader = new FileReader();
                          reader.onload = (e) => resolve(new Uint8Array(e.target.result));
                          reader.onerror = (e) => reject(new Error('Failed to read ZIP file'));
                          reader.readAsArrayBuffer(updateZipFile);
                        });

                        await lambda.updateFunctionCode({
                          FunctionName: resourceId,
                          ZipFile: zipContent
                        }).promise();

                        alert('Function code updated successfully!');
                        fetchDetails();
                      } catch (e) {
                        alert('Update Error: ' + e.message);
                      } finally {
                        setUpdatingCode(false);
                      }
                    }}
                  >
                    {updatingCode ? 'Updating...' : 'Upload & Update ZIP'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {type === 'lambda' && Object.keys(sourceFiles).length > 0 && (
            <div className="card" style={{ marginTop: '2rem' }}>
              <h3>Source Code</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '250px 1fr', gap: '1.5rem', marginTop: '1rem', height: '400px' }}>
                <div style={{ borderRight: '1px solid var(--border-color)', paddingRight: '1rem', overflowY: 'auto' }}>
                  <ul style={{ listStyle: 'none', padding: 0 }}>
                    {Object.keys(sourceFiles).sort().map(name => (
                      <li 
                        key={name} 
                        style={{ 
                          padding: '0.5rem', 
                          cursor: sourceFiles[name].dir ? 'default' : 'pointer',
                          backgroundColor: selectedFileName === name ? 'var(--input-bg)' : 'transparent',
                          borderRadius: '4px',
                          fontSize: '0.875rem',
                          color: selectedFileName === name ? 'var(--text-color)' : 'var(--text-muted)',
                          marginBottom: '2px'
                        }}
                        onClick={() => !sourceFiles[name].dir && handleFileSelect(name, sourceFiles[name])}
                      >
                        {sourceFiles[name].dir ? '📁' : '📄'} {name}
                      </li>
                    ))}
                  </ul>
                </div>
                <div style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ padding: '0.5rem', backgroundColor: 'rgba(255,255,255,0.05)', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {selectedFileName || 'Select a file to view content'}
                  </div>
                  <pre style={{ 
                    flex: 1,
                    margin: 0,
                    padding: '1rem', 
                    backgroundColor: '#1a1a1a', 
                    color: '#e4e4e7',
                    overflow: 'auto',
                    fontFamily: 'monospace',
                    fontSize: '0.8125rem',
                    lineHeight: '1.5',
                    borderRadius: '0 0 4px 4px'
                  }}>
                    {selectedFileContent}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {type === 'stepfunctions' && (
            <div className="grid">
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3>State Machine Configuration</h3>
                  <span className="tag tag-outline">Read-only</span>
                </div>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>ARN:</span>
                    <span style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{resourceId.split(':').pop()}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Status:</span>
                    <span className={`tag ${details.status === 'ACTIVE' ? 'tag-success' : 'tag-danger'}`}>
                      {details.status}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Type:</span>
                    <span className="tag">{details.type}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Created:</span>
                    <span>{new Date(details.creationDate).toLocaleString()}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Executions:</span>
                    <span>{details.executions?.length || 0}</span>
                  </div>
                </div>
                
                <div style={{ marginTop: '1rem', padding: '1rem', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '4px' }}>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', margin: 0 }}>
                    <strong>Note:</strong> Step Functions state machine definitions are immutable. 
                    To modify configuration, you must create a new state machine.
                  </p>
                </div>
              </div>
              
              <div className="card">
                <h3>Start New Execution</h3>
                <textarea 
                  id="stepFunctionInput"
                  className="input" 
                  style={{ height: '100px', marginBottom: '1rem', fontFamily: 'monospace' }}
                  defaultValue='{ "key": "value" }'
                  placeholder="Enter execution input (JSON)"
                />
                <button 
                  className="btn btn-primary" 
                  style={{ width: '100%' }}
                  onClick={async () => {
                    try {
                      const input = document.getElementById('stepFunctionInput').value;
                      await startStepFunctionExecution(input);
                      document.getElementById('stepFunctionInput').value = '{ "key": "value" }';
                    } catch (e) {
                      alert('Error: ' + e.message);
                    }
                  }}
                >
                  Start Execution
                </button>
              </div>
              
              <div className="card" style={{ gridColumn: 'span 2' }}>
                <h3>State Machine Definition</h3>
                <pre style={{ 
                  marginTop: '1rem',
                  padding: '1rem', 
                  backgroundColor: '#1a1a1a', 
                  color: '#e4e4e7',
                  overflow: 'auto',
                  fontFamily: 'monospace',
                  fontSize: '0.8125rem',
                  borderRadius: '4px'
                }}>
                  {details.definition}
                </pre>
              </div>

              <div className="card" style={{ gridColumn: 'span 2' }}>
                <h3>Recent Executions ({details.executions?.length || 0})</h3>
                <table style={{ marginTop: '1rem' }}>
                  <thead>
                    <tr>
                      <th>Execution Name</th>
                      <th>Status</th>
                      <th>Started</th>
                      <th>Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {details.executions?.map((ex) => (
                      <tr key={ex.executionArn}>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.875rem' }}>{ex.name}</td>
                        <td>
                          <span className={`tag ${
                            ex.status === 'SUCCEEDED' ? 'tag-success' : 
                            ex.status === 'FAILED' ? 'tag-danger' : 
                            ex.status === 'RUNNING' ? 'tag-outline' : ''
                          }`}>
                            {ex.status}
                          </span>
                        </td>
                        <td>{new Date(ex.startDate).toLocaleString()}</td>
                        <td>
                          {ex.stopDate ? 
                            `${Math.round((new Date(ex.stopDate) - new Date(ex.startDate)) / 1000)}s` : 
                            'Running'
                          }
                        </td>
                      </tr>
                    ))}
                    {(!details.executions || details.executions.length === 0) && (
                      <tr>
                        <td colSpan="4" style={{ textAlign: 'center' }}>No executions found</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {type === 'lambda' && (
            <div className="card" style={{ marginTop: '2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <h3>Recent CloudWatch Logs</h3>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button 
                    className={`btn ${autoRefreshLogs ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setAutoRefreshLogs(!autoRefreshLogs)}
                  >
                    {autoRefreshLogs ? 'Auto-Refresh ON' : 'Auto-Refresh OFF'}
                  </button>
                  <button 
                    className="btn btn-outline" 
                    onClick={() => {
                      setLastLogTimestamp(null);
                      setLogs([]);
                      fetchLogs();
                    }}
                    disabled={fetchingLogs}
                  >
                    {fetchingLogs ? 'Refreshing...' : 'Refresh Logs'}
                  </button>
                  <button 
                    className="btn btn-outline" 
                    style={{ color: '#ef4444' }}
                    onClick={() => {
                      setLogs([]);
                      setLastLogTimestamp(null);
                    }}
                    disabled={logs.length === 0}
                  >
                    Clear Logs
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
                {logs.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {logs.map((log, idx) => (
                      <div key={idx} style={{ display: 'flex', gap: '1rem', padding: '4px 0', borderBottom: '1px solid #333' }}>
                        <span style={{ color: 'var(--primary)', flexShrink: 0 }}>
                          [{new Date(log.timestamp).toLocaleTimeString()}]
                        </span>
                        <span style={{ color: '#e4e4e7', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                          {log.message.trim()}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>No logs found</p>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ResourceDetails;
