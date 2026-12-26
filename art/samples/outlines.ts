import '../../src/core/installDeterministicMath';
import { loadPrebuiltPark } from '../../src/boot/prebuiltPark';

void loadPrebuiltPark().then(() => import('./outlineLab'));
