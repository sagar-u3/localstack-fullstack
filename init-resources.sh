#!/bin/bash
set -e

# Configuration
REGION="ap-south-1"
ACCOUNT_ID="000000000000"

# Directories inside the container
BASE_DIR="/opt/project/TicTac/terraform/environments/dev/ttl_cms_imports/migrations"
QUIZ_LAMBDA_DIR="$BASE_DIR/quiz_attempt_lambda"
PROGRESS_LAMBDA_DIR="$BASE_DIR/progress_lambda"
QUIZ_MIGRATION_DIR="$BASE_DIR/quiz_attempt_migration"

echo "Environment ready! Provisioning resources in $REGION..."

# Function to build lambdas
build_lambdas() {
    local dir=$1
    echo "Building lambdas in $dir..."
    cd "$dir"
    # Make sure scripts are executable
    chmod +x *.sh
    ./build_lambda_packages.sh
}

# 1. Build everything
build_lambdas "$QUIZ_LAMBDA_DIR"
build_lambdas "$PROGRESS_LAMBDA_DIR"

# 2. Create SQS Queue
echo "Creating SQS queue: TTL_Events..."
awslocal sqs create-queue --queue-name TTL_Events --region $REGION || true

# 3. Create Lambda Functions
create_lambda() {
    local zip_file=$1
    local lambda_name=$(basename "$zip_file" .zip)
    local env_vars=$2
    echo "Creating Lambda: $lambda_name..."
    
    # Delete if exists
    awslocal lambda delete-function --function-name "$lambda_name" --region $REGION 2>/dev/null || true
    
    local create_cmd=(
        awslocal lambda create-function \
            --function-name "$lambda_name" \
            --runtime python3.9 \
            --handler lambda_function.lambda_handler \
            --role arn:aws:iam::$ACCOUNT_ID:role/lambda-role \
            --zip-file "fileb://$zip_file" \
            --region $REGION
    )

    if [ ! -z "$env_vars" ]; then
        create_cmd+=(--environment "Variables={$env_vars}")
    fi

    "${create_cmd[@]}"
}

echo "Provisioning Quiz Attempt Lambdas..."
for zip in "$QUIZ_LAMBDA_DIR/build"/*.zip; do
    [ -e "$zip" ] || continue
    name=$(basename "$zip" .zip)
    vars=""
    case "$name" in
        "get_tao_token")
            vars="TAO_CLIENT_ID=test,TAO_CLIENT_SECRET=test,TAO_TOKEN_URL=http://tao:8080/token"
            ;;
        "check_or_create_attempt")
            vars="TARGET_API_URL=http://quiz-attempt-service:5000,neo4j_secret_name=neo4j-auth"
            ;;
    esac
    create_lambda "$zip" "$vars"
done

echo "Provisioning Progress Lambdas..."
for zip in "$PROGRESS_LAMBDA_DIR/build"/*.zip; do
    [ -e "$zip" ] || continue
    name=$(basename "$zip" .zip)
    vars=""
    if [ "$name" == "ttl_events_consumer" ]; then
        vars="PROGRESS_SERVICE_URL=http://progress-service:5000/progress"
    fi
    create_lambda "$zip" "$vars"
done

# 4. Create Step Function
echo "Creating Step Function: TaoWebhookHandler..."
ASL_FILE="$QUIZ_MIGRATION_DIR/TaoWebhookHandler.asl.json"
# Replace Account ID in ASL for LocalStack compatibility
TEMP_ASL="/tmp/TaoWebhookHandler.local.json"
sed "s/311278774119/000000000000/g" "$ASL_FILE" > "$TEMP_ASL"

awslocal stepfunctions delete-state-machine --state-machine-arn "arn:aws:states:$REGION:$ACCOUNT_ID:stateMachine:TaoWebhookHandler" 2>/dev/null || true

awslocal stepfunctions create-state-machine \
    --name TaoWebhookHandler \
    --definition "$(cat "$TEMP_ASL")" \
    --role-arn arn:aws:iam::$ACCOUNT_ID:role/stepfunction-role \
    --region $REGION

echo "Successfully provisioned all resources!"
