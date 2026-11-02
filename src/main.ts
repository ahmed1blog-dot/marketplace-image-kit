import './styles/base.css';
import { MarketplaceImageApp } from './ui/app';

const appRoot = document.getElementById('app');
if (appRoot) {
  new MarketplaceImageApp(appRoot);
}
