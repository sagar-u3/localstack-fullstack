import React, { useState, useEffect } from 'react';
import { s3, sqs, sns, lambda, stepfunctions } from '../aws-config';

const Dashboard = () => {
  const [stats, setStats] = useState({
    s3: 0,
    sqs: 0,
    sns: 0,
    lambda: 0,
    stepfunctions: 0,
  });
  const [loading, setLoading] = useState(true);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const [s3Data, sqsData, snsData, lambdaData, stepfunctionsData] = await Promise.all([
        s3.listBuckets().promise(),
        sqs.listQueues().promise(),
        sns.listTopics().promise(),
        lambda.listFunctions().promise(),
        stepfunctions.listStateMachines().promise(),
      ]);

      console.log('Dashboard stats fetched:', { s3Data, sqsData, snsData, lambdaData, stepfunctionsData });

      setStats({
        s3: s3Data.Buckets?.length || 0,
        sqs: sqsData.QueueUrls?.length || 0,
        sns: snsData.Topics?.length || 0,
        lambda: lambdaData.Functions?.length || 0,
        stepfunctions: stepfunctionsData.stateMachines?.length || 0,
      });
    } catch (err) {
      console.error('Error fetching stats:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const statItems = [
    { label: 'S3 Buckets', value: stats.s3, color: '#3b82f6' },
    { label: 'SQS Queues', value: stats.sqs, color: '#10b981' },
    { label: 'SNS Topics', value: stats.sns, color: '#f59e0b' },
    { label: 'Lambda Functions', value: stats.lambda, color: '#ef4444' },
    { label: 'Step Functions', value: stats.stepfunctions, color: '#8b5cf6' },
  ];

  return (
    <div>
      <h1>LocalStack Dashboard</h1>
      <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>Status overview of your local AWS resources</p>
      
      <div className="grid">
        {statItems.map((item) => (
          <div key={item.label} className="card" style={{ borderLeft: `4px solid ${item.color}` }}>
            <h3 style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>{item.label}</h3>
            <p style={{ fontSize: '2.5rem', fontWeight: 'bold', margin: '0.5rem 0' }}>{loading ? '...' : item.value}</p>
            <div className="tag">Region: ap-south-1</div>
          </div>
        ))}
      </div>

      <div className="card">
        <h3>System Status</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '1rem' }}>
          <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#10b981', boxShadow: '0 0 8px #10b981' }}></div>
          <span>LocalStack is running on <a href="http://localhost:4566" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)' }}>localhost:4566</a></span>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
