import React from 'react';
import { Routes, Route, Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Dashboard from './components/Dashboard';
import S3Manager from './components/S3Manager';
import SQSManager from './components/SQSManager';
import SNSManager from './components/SNSManager';
import LambdaManager from './components/LambdaManager';
import StepFunctionManager from './components/StepFunctionManager';
import ResourceDetails from './components/ResourceDetails';

// Helper functions for encoding/decoding resource IDs
const encodeResourceId = (id) => {
  return btoa(id).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
};

const decodeResourceId = (encoded) => {
  // Add padding if needed
  const padding = '='.repeat((4 - (encoded.length % 4)) % 4);
  const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/') + padding;
  return atob(base64);
};

const Layout = ({ children }) => {
  const location = useLocation();
  
  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  return (
    <div className="layout">
      <aside className="sidebar">
        <div style={{ padding: '0 1rem', marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 'bold', letterSpacing: '-0.025em' }}>
            <span style={{ color: 'var(--primary)' }}>Local</span>Stack Manager
          </h2>
        </div>
        
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <Link to="/" className={`nav-item ${isActive('/') ? 'active' : ''}`}>
            📊 Dashboard
          </Link>
          <Link to="/s3" className={`nav-item ${isActive('/s3') ? 'active' : ''}`}>
            🪣 S3 Buckets
          </Link>
          <Link to="/sqs" className={`nav-item ${isActive('/sqs') ? 'active' : ''}`}>
            📩 SQS Queues
          </Link>
          <Link to="/sns" className={`nav-item ${isActive('/sns') ? 'active' : ''}`}>
            📢 SNS Topics
          </Link>
          <Link to="/lambda" className={`nav-item ${isActive('/lambda') ? 'active' : ''}`}>
            λ Lambda Functions
          </Link>
          <Link to="/stepfunctions" className={`nav-item ${isActive('/stepfunctions') ? 'active' : ''}`}>
            ⚙️ Step Functions
          </Link>
        </nav>

        <div style={{ marginTop: 'auto', padding: '1rem', background: 'var(--glass)', borderRadius: '0.75rem', fontSize: '0.8125rem' }}>
          <p style={{ color: 'var(--text-muted)', marginBottom: '0.5rem' }}>Connection Status</p>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
             <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981' }}></div>
             <span>Connected to LocalStack</span>
          </div>
        </div>
      </aside>

      <main className="main-content">
        {children}
      </main>
    </div>
  );
};

// Wrapper components to handle navigation
const S3ManagerWrapper = () => {
  const navigate = useNavigate();
  return <S3Manager onViewDetails={(id) => navigate(`/s3/${encodeResourceId(id)}`)} />;
};

const SQSManagerWrapper = () => {
  const navigate = useNavigate();
  return <SQSManager onViewDetails={(id) => navigate(`/sqs/${encodeResourceId(id)}`)} />;
};

const LambdaManagerWrapper = () => {
  const navigate = useNavigate();
  return <LambdaManager onViewDetails={(id) => navigate(`/lambda/${encodeResourceId(id)}`)} />;
};

const StepFunctionManagerWrapper = () => {
  const navigate = useNavigate();
  return <StepFunctionManager onViewDetails={(id) => navigate(`/stepfunctions/${encodeResourceId(id)}`)} />;
};

// Resource detail wrapper
const ResourceDetailWrapper = ({ type }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  
  let decodedId;
  try {
    decodedId = decodeResourceId(id);
  } catch (e) {
    console.error('Failed to decode resource ID:', e);
    decodedId = id; // Fallback to original if decode fails
  }
  
  return (
    <ResourceDetails 
      type={type} 
      resourceId={decodedId} 
      onBack={() => navigate(`/${type}`)} 
    />
  );
};

const App = () => {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/s3" element={<S3ManagerWrapper />} />
        <Route path="/s3/:id" element={<ResourceDetailWrapper type="s3" />} />
        <Route path="/sqs" element={<SQSManagerWrapper />} />
        <Route path="/sqs/:id" element={<ResourceDetailWrapper type="sqs" />} />
        <Route path="/sns" element={<SNSManager />} />
        <Route path="/lambda" element={<LambdaManagerWrapper />} />
        <Route path="/lambda/:id" element={<ResourceDetailWrapper type="lambda" />} />
        <Route path="/stepfunctions" element={<StepFunctionManagerWrapper />} />
        <Route path="/stepfunctions/:id" element={<ResourceDetailWrapper type="stepfunctions" />} />
      </Routes>
    </Layout>
  );
};

export default App;
