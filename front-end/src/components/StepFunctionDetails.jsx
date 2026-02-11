import React, { useState, useEffect } from 'react';
import { stepfunctions } from '../aws-config';

const StepFunctionDetails = ({ resourceId, onBack }) => {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchStepFunctionDetails = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const [desc, execs] = await Promise.all([
        stepfunctions.describeStateMachine({ stateMachineArn: resourceId }).promise(),
        stepfunctions.listExecutions({ stateMachineArn: resourceId, maxResults: 10 }).promise()
      ]);
      
      setDetails({ ...desc, executions: execs.executions });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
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
      fetchStepFunctionDetails();
    } catch (err) {
      alert('Error starting execution: ' + err.message);
    }
  };

  useEffect(() => {
    fetchStepFunctionDetails();
  }, [resourceId]);

  if (loading) {
    return <p>Loading state machine details...</p>;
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
  );
};

export default StepFunctionDetails;
