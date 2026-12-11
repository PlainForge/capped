import Icon from './Icon';
import { categoryVars } from '../lib/categoryStyle';

export default function CategoryIcon({ category, size = 44 }) {
  return (
    <span
      className="cat-icon"
      style={{ ...categoryVars(category), width: size, height: size, borderRadius: size * 0.32 }}
      aria-hidden="true"
    >
      <Icon name={category?.icon} size={Math.round(size * 0.52)} />
    </span>
  );
}
