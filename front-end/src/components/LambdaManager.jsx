import React, { useState, useEffect } from 'react';
import { lambda, iam } from '../aws-config';
import JSZip from 'jszip';

const LambdaManager = ({ onViewDetails }) => {
  const [functions, setFunctions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  
  // Creation state
  const [newName, setNewName] = useState('');
  const [runtime, setRuntime] = useState('python3.8');
  const [handler, setHandler] = useState('lambda_function.lambda_handler');
  const [mode, setMode] = useState('editor'); // 'editor' or 'zip'
  const [code, setCode] = useState(`def lambda_handler(event, context):
    print("Hello from LocalStack!")
    return {
        'statusCode': 200,
        'body': 'Hello World'
    }`);
  const [zipFile, setZipFile] = useState(null);

  const fetchFunctions = async () => {
    try {
      setLoading(true);
      const data = await lambda.listFunctions().promise();
      setFunctions(data.Functions || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const runtimeDefaults = {
    'python3.8': {
      handler: 'lambda_function.lambda_handler',
      code: `def lambda_handler(event, context):
    print("Hello from LocalStack!")
    return {
        'statusCode': 200,
        'body': 'Hello World'
    }`
    },
    'nodejs12.x': {
      handler: 'index.handler',
      code: `exports.handler = async (event) => {
    console.log("Hello from LocalStack!");
    return {
        statusCode: 200,
        body: JSON.stringify('Hello World'),
    };
};`
    }
  };

  const handleRuntimeChange = (e) => {
    const selected = e.target.value;
    setRuntime(selected);
    if (mode === 'editor' && runtimeDefaults[selected]) {
      setHandler(runtimeDefaults[selected].handler);
      setCode(runtimeDefaults[selected].code);
    }
  };

  const createFunction = async (e) => {
    e.preventDefault();
    if (!newName) return;

    try {
      setCreating(true);
      
      let zipContent;

      if (mode === 'editor') {
        // 1. Create a ZIP of the code from editor
        const zip = new JSZip();
        const fileName = runtime.startsWith('python') ? 'lambda_function.py' : 'index.js';
        zip.file(fileName, code);
        zipContent = await zip.generateAsync({ type: 'uint8array' });
      } else {
        // 2. Read the uploaded ZIP file
        if (!zipFile) {
          alert('Please select a ZIP file');
          setCreating(false);
          return;
        }
        zipContent = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => resolve(new Uint8Array(e.target.result));
          reader.onerror = (e) => reject(new Error('Failed to read ZIP file'));
          reader.readAsArrayBuffer(zipFile);
        });
      }

      // 3. Create dummy role (required by AWS API, though LocalStack is lenient)
      const roleArn = 'arn:aws:iam::000000000000:role/lambda-role';
      
      // 4. Create Lambda
      await lambda.createFunction({
        FunctionName: newName,
        Runtime: runtime,
        Role: roleArn,
        Handler: handler,
        Code: {
          ZipFile: zipContent
        }
      }).promise();

      setNewName('');
      setZipFile(null);
      fetchFunctions();
      alert('Function created successfully!');
    } catch (err) {
      alert('Error creating function: ' + err.message);
    } finally {
      setCreating(false);
    }
  };

  const deleteFunction = async (name) => {
    if (!window.confirm(`Delete function ${name}?`)) return;
    try {
      await lambda.deleteFunction({ FunctionName: name }).promise();
      fetchFunctions();
    } catch (err) {
      alert('Error deleting function: ' + err.message);
    }
  };

  useEffect(() => {
    fetchFunctions();
  }, []);

  return (
    <div className="manager">
      <div className="grid">
        <div className="card">
          <h2>Create Function</h2>
          
          <div className="tabs" style={{ display: 'flex', gap: '1rem', marginTop: '1rem', marginBottom: '1rem' }}>
            <button 
              className={`btn ${mode === 'editor' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setMode('editor')}
              style={{ flex: 1 }}
            >
              Code Editor
            </button>
            <button 
              className={`btn ${mode === 'zip' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setMode('zip')}
              style={{ flex: 1 }}
            >
              ZIP Upload
            </button>
          </div>

          <form onSubmit={createFunction} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="form-group">
              <label>Function Name</label>
              <input 
                type="text" 
                className="input" 
                placeholder="my-function" 
                value={newName} 
                onChange={(e) => setNewName(e.target.value)} 
                required
              />
            </div>
            
            <div className="grid">
              <div className="form-group">
                <label>Runtime</label>
                <select className="input" value={runtime} onChange={handleRuntimeChange}>
                  <option value="python3.8">Python 3.8</option>
                  <option value="nodejs12.x">Node.js 12.x</option>
                  <option value="java11">Java 11</option>
                  <option value="go1.x">Go 1.x</option>
                </select>
              </div>
              <div className="form-group">
                <label>Handler</label>
                <input 
                  type="text" 
                  className="input" 
                  value={handler} 
                  onChange={(e) => setHandler(e.target.value)} 
                  required
                />
              </div>
            </div>

            {mode === 'editor' ? (
              <div className="form-group">
                <label>Code</label>
                <textarea 
                  className="input" 
                  style={{ height: '150px', fontFamily: 'monospace', fontSize: '0.8rem' }}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required={mode === 'editor'}
                />
              </div>
            ) : (
              <div className="form-group">
                <label>ZIP File</label>
                <input 
                  type="file" 
                  className="input" 
                  accept=".zip"
                  onChange={(e) => setZipFile(e.target.files[0])}
                  required={mode === 'zip'}
                />
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
                  Upload a .zip file containing your function code.
                </p>
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create Lambda'}
            </button>
          </form>
        </div>

        <div className="card">
          <h2>Existing Functions</h2>
          {loading ? (
            <p>Loading functions...</p>
          ) : error ? (
            <p style={{ color: '#ef4444' }}>Error: {error}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Runtime</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {functions.map((fn) => (
                  <tr key={fn.FunctionArn}>
                    <td>{fn.FunctionName}</td>
                    <td><span className="tag">{fn.Runtime}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button className="btn btn-outline" onClick={() => onViewDetails(fn.FunctionName)}>Details</button>
                        <button className="btn btn-outline" style={{ color: '#ef4444' }} onClick={() => deleteFunction(fn.FunctionName)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {functions.length === 0 && (
                  <tr>
                    <td colSpan="3" style={{ textAlign: 'center' }}>No functions found</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default LambdaManager;
