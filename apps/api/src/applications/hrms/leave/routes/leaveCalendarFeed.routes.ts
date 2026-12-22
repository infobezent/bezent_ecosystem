import { Router } from 'express';
import { leaveCalendarFeedService } from '../service/leaveCalendarFeed.service.js';

/** Public (token-protected) calendar feed; mounted outside the authenticated routers. */
export const leaveCalendarFeedRouter = Router();

leaveCalendarFeedRouter.get('/:token.ics', async (req, res, next) => {
  try {
    const body = await leaveCalendarFeedService.feed(String(req.params.token));
    res.set({
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'private, max-age=900',
      'X-Robots-Tag': 'noindex',
    });
    res.status(200).send(body);
  } catch (err) {
    next(err);
  }
});
