// =====================================================================
// AgriConnect — connexion.js                                    (Lot 2)
// Connexion, mot de passe oublié, choix d'un nouveau mot de passe.
// =====================================================================

import { RACINE } from '../commun/chemins.js';
import { supabase } from '../commun/config.js';
import { getProfil, getErreurProfil, accueilDuRole } from '../commun/auth.js';
import { afficherLayout, libelleRole } from '../commun/layout.js';
import { esc } from '../commun/format.js';
import { afficherMessage, afficherErreur, messageErreur, pendant } from '../commun/ui.js';

// Mettre à false pour masquer les comptes de démonstration
const AFFICHER_COMPTES_DEMO = true;
const COMPTES_DEMO = [
  ['fatou@demo.agriconnect.sn', 'Fatou', 'Cliente banabana'],
  ['modou@demo.agriconnect.sn', 'Modou', 'Point relais · Mboro'],
  ['astou@demo.agriconnect.sn', 'Astou', 'Point relais · Notto'],
  ['cheikh@demo.agriconnect.sn', 'Cheikh', 'Livreur'],
  ['awa@demo.agriconnect.sn', 'Awa', 'Productrice'],
  ['admin@demo.agriconnect.sn', 'Admin', 'Administrateur']
];

const blocs = {
  connexion: document.getElementById('bloc-connexion'),
  oubli: document.getElementById('bloc-oubli'),
  nouveau: document.getElementById('bloc-nouveau')
};
function montrer(nom) {
  Object.entries(blocs).forEach(([k, el]) => el.classList.toggle('cache', k !== nom));
}

const recuperation = location.hash.includes('type=recovery');
let profil = await getProfil();
afficherLayout(profil);

// Adresse de retour : seulement une page de ce site
function adresseRetour(role) {
  const retour = new URLSearchParams(location.search).get('retour');
  if (retour && retour.startsWith('/') && !retour.startsWith('//')) return retour;
  return accueilDuRole(role);
}

supabase.auth.onAuthStateChange((evenement) => {
  if (evenement === 'PASSWORD_RECOVERY') montrer('nouveau');
});
if (recuperation) montrer('nouveau');

if (new URLSearchParams(location.search).get('suspendu')) {
  afficherMessage('Ce compte est suspendu ou fermé. Contactez AgriConnect.', 'erreur', 8000);
}
if (profil && !recuperation) {
  const zone = document.getElementById('deja-connecte');
  zone.classList.remove('cache');
  zone.innerHTML = `<p>Vous êtes connecté en tant que <strong>${esc(profil.prenom)}</strong> (${esc(libelleRole(profil))}).</p>
    <div class="actions"><a class="btn" href="${adresseRetour(profil.role)}">Continuer</a>
    <button class="btn btn--secondaire" type="button" id="changer">Changer de compte</button></div>`;
  zone.querySelector('#changer').addEventListener('click', async () => {
    await supabase.auth.signOut();
    profil = null;
    zone.classList.add('cache');
    afficherLayout(null);
    afficherMessage('Déconnecté : choisissez un compte ci-dessous.', 'info');
  });
}

async function connecterAvec(email, mdp, bouton) {
  if (!email || !mdp) return afficherMessage('Saisissez votre e-mail et votre mot de passe.', 'erreur');
  await pendant(bouton, async () => {
    if (profil) await supabase.auth.signOut();
    const { error } = await supabase.auth.signInWithPassword({ email, password: mdp });
    if (error) return afficherErreur(error);
    profil = await getProfil(true);
    if (!profil) {
      return afficherErreur(getErreurProfil() || new Error('Profil introuvable pour ce compte.'));
    }
    if (profil.statut === 'suspendu') {
      await supabase.auth.signOut();
      profil = null;
      return afficherMessage('Ce compte est suspendu ou fermé. Contactez AgriConnect.', 'erreur', 8000);
    }
    location.href = adresseRetour(profil.role);
  }, 'Connexion…');
}

// ------------------------------------------------------------ Connexion
document.getElementById('form-connexion').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('email').value.trim();
  const mdp = document.getElementById('mdp').value;
  const bouton = e.submitter || e.target.querySelector('[type="submit"]');
  await connecterAvec(email, mdp, bouton);
});

// --------------------------------------------------- Mot de passe oublié
document.getElementById('lien-oubli').addEventListener('click', () => {
  document.getElementById('email-oubli').value = document.getElementById('email').value;
  montrer('oubli');
});
document.getElementById('retour-connexion').addEventListener('click', () => montrer('connexion'));

document.getElementById('form-oubli').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('email-oubli').value.trim();
  if (!email) return;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: new URL(`${RACINE}connexion.html`, location.href).href });
  if (error) return afficherErreur(error);
  afficherMessage('Si un compte existe pour cet e-mail, un lien vient d’être envoyé.', 'succes', 8000);
  montrer('connexion');
});

document.getElementById('form-nouveau').addEventListener('submit', async (e) => {
  e.preventDefault();
  const mdp = document.getElementById('mdp-nouveau').value;
  if (mdp.length < 6) return afficherMessage('6 caractères au minimum.', 'erreur');
  const { error } = await supabase.auth.updateUser({ password: mdp });
  if (error) return afficherMessage(messageErreur(error), 'erreur');
  afficherMessage('Mot de passe enregistré.', 'succes');
  profil = await getProfil(true);
  location.href = accueilDuRole(profil?.role);
});

// ------------------------------------------------- Comptes de démonstration
const blocDemo = document.getElementById('comptes-demo');
if (!AFFICHER_COMPTES_DEMO) {
  blocDemo.remove();
} else {
  const liste = document.getElementById('liste-demo');
  liste.innerHTML = COMPTES_DEMO.map(([email, nom, role]) =>
    `<button type="button" class="btn btn--secondaire btn-demo" data-email="${esc(email)}">
      <strong>${esc(nom)}</strong><small>${esc(role)}</small>
    </button>`).join('');
  liste.addEventListener('click', (e) => {
    const b = e.target.closest('[data-email]');
    if (!b) return;
    montrer('connexion');
    document.getElementById('email').value = b.dataset.email;
    document.getElementById('mdp').value = 'AgriDemo2026';
    connecterAvec(b.dataset.email, 'AgriDemo2026', b);
  });
}
