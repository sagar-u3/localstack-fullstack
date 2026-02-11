import React, { useState, useEffect } from 'react';
import { lambda, cloudwatchlogs } from '../aws-config';
import JSZip from 'jszip';

const LambdaFunctionDetails = ({ resourceId, onBack }) => {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [logs, setLogs] = useState([]);
  const [fetchingLogs, setFetchingLogs] = useState(false);
  const [autoRefreshLogs, setAutoRefreshLogs] = useState(true);
  const [lastLogTimestamp, setLastLogTimestamp] = useState(null);
  const [updatingCode, setUpdatingCode] = useState(false);
  const [fetchingSource, setFetchingSource] = useState(false);
  const [updateZipFile, setUpdateZipFile] = useState(null);
  const [sourceFiles, setSourceFiles] = useState({});
  const [selectedFileName, setSelectedFileName] = useState('');
  const [selectedFileContent, setSelectedFileContent] = useState('');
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

  const fetchFunctionDetails = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const data = await lambda.getFunction({ FunctionName: resourceId }).promise();
      setDetails(data.Configuration);
      setEnvParams(data.Configuration.Environment?.Variables || {});
      
      if (data.Code && data.Code.Location) {
        fetchSource(data.Code.Location);
      }
      
      fetchLogs();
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
      fetchFunctionDetails();
    } catch (err) {
      alert('Update Error: ' + err.message);
    } finally {
      setSaveLoading(false);
    }
  };

  useEffect(() => {
    fetchFunctionDetails();
  }, [resourceId]);

  useEffect(() => {
    if (autoRefreshLogs) {
      const interval = setInterval(() => {
        fetchLogs();
      }, 5000);

      return () => clearInterval(interval);
    }
  }, [resourceId, autoRefreshLogs, lastLogTimestamp]);

  if (loading) {
    return <p>Loading function details...</p>;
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
              <button className="btn btn-outline" onClick={() => { setEditingEnv(false); fetchFunctionDetails(); }}>Cancel</button>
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
                fetchFunctionDetails();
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
  );

  if (Object.keys(sourceFiles).length > 0) {
    return (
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
    );
  }

  return (
    <>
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
    </>
  );
};

export default LambdaFunctionDetails;
