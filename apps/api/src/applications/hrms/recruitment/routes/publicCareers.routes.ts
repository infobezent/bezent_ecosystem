import { Router } from 'express';
import { publicCareersController } from '../controller/publicCareers.controller.js';

export const publicCareersRouter = Router();

publicCareersRouter.get('/:companySlug/jobs', publicCareersController.listJobs);
publicCareersRouter.get('/:companySlug/jobs/:jobId', publicCareersController.getJobById);
publicCareersRouter.post('/:companySlug/resumes/upload', publicCareersController.uploadResume);
publicCareersRouter.post('/:companySlug/jobs/:jobId/apply', publicCareersController.apply);
