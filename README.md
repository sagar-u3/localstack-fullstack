# LocalStack Manager

A web-based UI for managing and monitoring AWS resources running on LocalStack. This tool provides an intuitive interface to interact with S3, SQS, SNS, Lambda, and Step Functions in your local development environment.

## Features

- **S3 Management**: Create, list, and manage S3 buckets and objects
- **SQS Management**: Monitor and manage SQS queues and messages
- **SNS Management**: Handle SNS topics and subscriptions
- **Lambda Functions**: View, invoke, and monitor Lambda functions
- **Step Functions**: Manage and execute Step Functions state machines
- **Real-time Monitoring**: View logs and execution details

## Prerequisites

- Docker and Docker Compose
- Node.js (for local development)

## Quick Start

1. Start the services:
```bash
docker-compose up -d
```

2. Access the UI at `http://localhost:5174`

3. LocalStack API is available at `http://localhost:4566`

## Configuration

The application uses the following default configuration:

- **Region**: ap-south-1
- **LocalStack Endpoint**: http://localhost:4566
- **UI Port**: 5174
- **Services**: S3, SQS, SNS, Lambda, IAM, Step Functions, CloudWatch Logs

## Project Structure

```
.
├── docker-compose.yaml       # Docker Compose configuration
├── init-resources.sh         # LocalStack initialization script
└── front-end/               # React frontend application
    ├── src/
    │   ├── components/      # React components for each AWS service
    │   └── aws-config.js    # AWS SDK configuration
    └── package.json
```

## Development

To run the frontend locally without Docker:

```bash
cd front-end
npm install
npm run dev
```

Set the LocalStack endpoint:
```bash
export VITE_LOCALSTACK_ENDPOINT=http://localhost:4566
```

## Persistence

LocalStack data is persisted in `~/.cache/localstack/volume` to maintain state across container restarts.

## License

MIT
