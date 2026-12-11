import { useLocation } from 'react-router-dom';

// Plays an enter animation based on the direction passed in navigation state.
// Extra props (ref, data-*) go straight onto the <main>.
export default function Page({ className = '', children, ...rest }) {
  const { state } = useLocation();
  const dir = state?.dir || 'fade';
  return (
    <main className={`page enter-${dir} ${className}`} {...rest}>
      {children}
    </main>
  );
}
