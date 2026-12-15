import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { essLeaveApi } from '../../api/essLeaveApi';

export type EssLeaveView = 'my' | 'calendar' | 'team';

function currentMonthRange(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const pad = (n: number) => String(n).padStart(2, '0');
  const last = new Date(y, m + 1, 0).getDate();
  return { from: `${y}-${pad(m + 1)}-01`, to: `${y}-${pad(m + 1)}-${pad(last)}` };
}

/** True when the signed-in employee has anyone reporting to them (directly or indirectly). */
function useManagesPeople(): boolean {
  const [manages, setManages] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const { from, to } = currentMonthRange();
    essLeaveApi
      .getTeamCalendar(from, to)
      .then((cal) => {
        if (!cancelled) setManages(cal.workforce > 0);
      })
      .catch(() => {
        if (!cancelled) setManages(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return manages;
}

const LINKS: Array<{ view: EssLeaveView; to: string; label: string }> = [
  { view: 'my', to: '/ess/leave', label: 'My Leave' },
  { view: 'calendar', to: '/ess/leave/calendar', label: 'Leave Calendar' },
  { view: 'team', to: '/ess/leave/team', label: 'Team Calendar' },
];

/** My Leave / Leave Calendar switch; managers also get a Team Calendar. */
export function EssLeaveViewSwitch({ active }: { active: EssLeaveView }) {
  const manages = useManagesPeople();
  return (
    <nav className="ess-leave-view-switch" aria-label="Leave views">
      {LINKS.filter((l) => l.view !== 'team' || manages || active === 'team').map((l) => (
        <Link
          key={l.view}
          to={l.to}
          className={`ess-leave-view-link${l.view === active ? ' ess-leave-view-link--active' : ''}`}
          aria-current={l.view === active ? 'page' : undefined}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
