import { createRoot } from 'react-dom/client';
import '@fontsource-variable/noto-sans-sc';
import '@chinese-fonts/dyh/dist/SmileySans-Oblique/result.css';
import '../app/globals.css';
import { GeometryLab } from '@/components/geometry-lab';

createRoot(document.getElementById('root')!).render(<GeometryLab />);
