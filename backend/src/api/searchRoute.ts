import { status as grpcStatus } from '@grpc/grpc-js';
import {
  isGrpcDeadlineError,
  isGrpcServiceError,
  ServiceError,
  WorkflowExecutionAlreadyStartedError,
  WorkflowFailedError
} from '@temporalio/client';
import { ApplicationFailure, TimeoutFailure } from '@temporalio/common';
import type { Request, Response } from 'express';
import { ALL_SUPPLIERS_FAILED_TYPE } from '../shared/constants';
import type { ApiErrorBody } from '../shared/types';
import type { SearchWorkflowHandle, TemporalGateway } from './temporalClient';
import { validateSearchRequest } from './validation';

function sendError(res: Response, statusCode: number, body: ApiErrorBody): void {
  if (res.writableEnded) return;
  res.status(statusCode).json(body);
}

function isTemporalUnavailable(err: unknown): boolean {
  if (isGrpcDeadlineError(err)) return true;
  if (isGrpcServiceError(err)) {
    return err.code === grpcStatus.UNAVAILABLE || err.code === grpcStatus.DEADLINE_EXCEEDED;
  }
  if (err instanceof ServiceError) {
    // Connection.connect() wraps waitForReady failures in ServiceError without gRPC details/metadata.
    if (!err.cause || !isGrpcServiceError(err.cause)) return true;
    return err.cause.code === grpcStatus.UNAVAILABLE || err.cause.code === grpcStatus.DEADLINE_EXCEEDED;
  }
  return false;
}

function mapErrorToResponse(err: unknown): { status: number; message: string } {
  if (err instanceof WorkflowExecutionAlreadyStartedError) {
    return { status: 409, message: 'A search with this requestId is already running' };
  }

  if (err instanceof WorkflowFailedError) {
    if (err.cause instanceof ApplicationFailure && err.cause.type === ALL_SUPPLIERS_FAILED_TYPE) {
      return { status: 502, message: 'Both hotel suppliers failed. Please try again.' };
    }
    if (err.cause instanceof TimeoutFailure) {
      return { status: 504, message: 'Hotel search timed out. Please try again.' };
    }
  }

  if (err instanceof TimeoutFailure) {
    return { status: 504, message: 'Hotel search timed out. Please try again.' };
  }

  if (isTemporalUnavailable(err)) {
    return { status: 503, message: 'Search service is temporarily unavailable' };
  }

  return { status: 500, message: 'Internal server error' };
}

export function createSearchHandler(deps: {
  temporal: TemporalGateway;
  enableScenarios: boolean;
}) {
  return async (req: Request, res: Response): Promise<void> => {
    const validation = validateSearchRequest(req.body, {
      enableScenarios: deps.enableScenarios
    });

    if (!validation.ok) {
      sendError(res, 400, {
        status: 'error',
        message: validation.message,
        fields: validation.fields
      });
      return;
    }

    let clientDisconnected = false;
    let handle: SearchWorkflowHandle | null = null;

    const cancelWorkflow = (): void => {
      if (!handle) return;
      const activeHandle = handle;
      handle = null;
      activeHandle.cancel().catch(() => {
        // The workflow may already have finished; ignore cancellation errors on a closed request.
      });
    };

    // Listen on res (not req): req 'close' can fire as soon as the JSON body is consumed.
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        cancelWorkflow();
      }
    });

    try {
      handle = await deps.temporal.startSearch(validation.value);

      // Handle the race where the client disconnected while startSearch() was still in flight.
      if (clientDisconnected) {
        cancelWorkflow();
        return;
      }

      const result = await handle.result();
      handle = null;

      if (clientDisconnected || res.writableEnded) return;
      res.status(200).json(result);
    } catch (err) {
      handle = null;
      if (clientDisconnected || res.writableEnded) return;
      const mapped = mapErrorToResponse(err);
      sendError(res, mapped.status, { status: 'error', message: mapped.message });
    }
  };
}
