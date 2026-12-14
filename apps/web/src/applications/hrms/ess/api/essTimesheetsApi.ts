import { essRequest } from './essApi';

/** ESS client for the employee's own timesheets (/api/v1/ess/timesheets*). */

export interface EssTimesheet {
  id: string;
  date: string;
  projectName: string;
  taskDescription: string;
  hours: number;
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  createdAt: string;
}

export const essTimesheetsApi = {
  // Timesheets
  getTimesheets: () => essRequest<{ timesheets: EssTimesheet[] }>('/timesheets'),
  logTimesheet: (payload: {
    date: string;
    projectName: string;
    taskDescription: string;
    hours: number;
  }) =>
    essRequest<EssTimesheet>('/timesheets/log', { method: 'POST', body: JSON.stringify(payload) }),
  updateTimesheet: (
    id: string,
    payload: {
      date?: string;
      projectName?: string;
      taskDescription?: string;
      hours?: number;
    },
  ) =>
    essRequest<EssTimesheet>(`/timesheets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTimesheet: (id: string) =>
    essRequest<{ success: boolean }>(`/timesheets/${id}`, { method: 'DELETE' }),
  submitTimesheets: (ids?: string[]) =>
    essRequest<{ submittedCount: number }>('/timesheets/submit', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
};
