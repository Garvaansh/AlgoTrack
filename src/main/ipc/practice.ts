import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/ipc'
import {
  getNextPendingInputSchema,
  recordAttemptInputSchema
} from '../../shared/schemas/practice'
import * as practiceService from '../services/practice'
import { registerHandler } from './register'

export function registerPracticeIpc(): void {
  registerHandler(
    IPC_CHANNELS.practiceRecordAttempt,
    z.tuple([recordAttemptInputSchema]),
    ([input]) => practiceService.recordAttempt(input)
  )

  registerHandler(IPC_CHANNELS.practiceGetResume, z.tuple([]), () =>
    practiceService.getResumeContext()
  )

  registerHandler(
    IPC_CHANNELS.practiceGetNextPending,
    z.tuple([getNextPendingInputSchema]),
    ([input]) => practiceService.getNextPending(input)
  )
}
