import React, { useState, useEffect } from 'react';
import { stepfunctions } from '../aws-config';

const StepFunctionManager = ({ onViewDetails }) => {
  const [stateMachines, setStateMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchStateMachines = async () => {
    try {
      setLoading(true);
      const data = await stepfunctions.listStateMachines().promise();
      setStateMachines(data.stateMachines || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const deleteStateMachine = async (arn) => {
    if (!window.confirm(`Delete state machine ${arn.split(':').pop()}?`)) return;
    try {
      await stepfunctions.deleteStateMachine({ stateMachineArn: arn }).promise();
      fetchStateMachines();
    } catch (err) {
      alert('Error deleting state machine: ' + err.message);
    }
  };

  useEffect(() => {
    fetchStateMachines();
  }, []);

  return (
    <div className="manager">
      <div className="card">
        <h2>Step Functions (State Machines)</h2>
        
        {loading ? (
          <p>Loading state machines...</p>
        ) : error ? (
          <p style={{ color: '#ef4444' }}>Error: {error}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {stateMachines.map((sm) => (
                <tr key={sm.stateMachineArn}>
                  <td>{sm.name}</td>
                  <td><span className="tag">{sm.type}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button className="btn btn-outline" onClick={() => onViewDetails(sm.stateMachineArn)}>Details</button>
                      <button className="btn btn-outline" style={{ color: '#ef4444' }} onClick={() => deleteStateMachine(sm.stateMachineArn)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
              {stateMachines.length === 0 && (
                <tr>
                  <td colSpan="3" style={{ textAlign: 'center' }}>No state machines found</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default StepFunctionManager;
