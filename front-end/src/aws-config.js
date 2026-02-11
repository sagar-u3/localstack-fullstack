import AWS from 'aws-sdk';
import S3 from 'aws-sdk/clients/s3';
import SQS from 'aws-sdk/clients/sqs';
import SNS from 'aws-sdk/clients/sns';
import Lambda from 'aws-sdk/clients/lambda';
import IAM from 'aws-sdk/clients/iam';
import StepFunctions from 'aws-sdk/clients/stepfunctions';
import CloudWatchLogs from 'aws-sdk/clients/cloudwatchlogs';

// Use environment variable for endpoint, fallback to localhost for local dev
const endpoint = import.meta.env.VITE_LOCALSTACK_ENDPOINT || 'http://localhost:4566';

const config = {
  region: 'ap-south-1',
  endpoint,
  s3ForcePathStyle: true,
  accessKeyId: 'test',
  secretAccessKey: 'test',
};

console.log('Initializing AWS SDK with config:', config);
AWS.config.update(config);

export const s3 = new S3();
export const sqs = new SQS();
export const sns = new SNS();
export const lambda = new Lambda();
export const iam = new IAM();
export const stepfunctions = new StepFunctions();
export const cloudwatchlogs = new CloudWatchLogs();

console.log('AWS Clients initialized for region:', AWS.config.region);
console.log('LocalStack endpoint:', endpoint);

export default AWS;
