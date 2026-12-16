// AgriConnect — introuvable.js (Lot 2) : page 404 avec la mise en page commune
import { getProfil } from '../commun/auth.js';
import { afficherLayout } from '../commun/layout.js';

afficherLayout(await getProfil());
