import { initials } from '../lib/util';

export default function Avatar({ profile, size = 40 }) {
  const style = { width: size, height: size, fontSize: size * 0.4 };
  if (profile?.photoURL) {
    return <img className="avatar" src={profile.photoURL} alt="" style={style} />;
  }
  return (
    <span className="avatar" style={style} aria-hidden="true">
      {initials(profile?.name)}
    </span>
  );
}
