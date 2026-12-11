import { useLocation } from 'react-router-dom';
import { usePane } from '../lib/pane';

// Plays an enter animation based on the direction passed in navigation state.
// In a pane (big screens: three pages side by side) the page stays put, so it only fades in once.
// Extra props (ref, data-*) go straight onto the <main>.
export default function Page({ className = '', children, ...rest }) {
  const { state } = useLocation();
  const pane = usePane();
  const dir = pane ? 'fade' : state?.dir || 'fade';
  return (
    <main className={`page enter-${dir} ${className}`} {...rest}>
      {children}
    </main>
  );
}
