// Hamburger menu toggle and mobile nav close logic

document.addEventListener('DOMContentLoaded', function() {
  const hamburger = document.querySelector('.hamburger');
  const navContainer = document.querySelector('.nav-container');

  // Create a close (cross) button for mobile nav if not present
  if (navContainer && !navContainer.querySelector('.nav-close')) {
    const closeBtn = document.createElement('button');
    closeBtn.className = 'nav-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.style.position = 'absolute';
    closeBtn.style.top = '18px';
    closeBtn.style.right = '18px';
    closeBtn.style.background = 'none';
    closeBtn.style.border = 'none';
    closeBtn.style.fontSize = '2.2em';
    closeBtn.style.color = '#277b52de';
    closeBtn.style.cursor = 'pointer';
    closeBtn.style.zIndex = '1002';
    navContainer.prepend(closeBtn);
  }

  const closeBtn = navContainer ? navContainer.querySelector('.nav-close') : null;

  function closeMenu() {
    navContainer.classList.remove('open');
    hamburger.classList.remove('open');
  }

  if (hamburger && navContainer) {
    hamburger.addEventListener('click', function() {
      hamburger.classList.toggle('open');
      navContainer.classList.toggle('open');
    });
    // Close menu when a nav link is clicked
    navContainer.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', closeMenu);
    });
    // Close menu when close (cross) button is clicked
    if (closeBtn) closeBtn.addEventListener('click', closeMenu);
  }

  // Hide nav-container by default on mobile
  if (navContainer) {
    navContainer.classList.remove('open');
  }
});

// Modal logic for two separate modals
const loginModal = document.querySelectorAll('.modal-overlay')[0];
const signupModal = document.querySelectorAll('.modal-overlay')[1];
const closeButtons = document.querySelectorAll('.close-button');
const loginBtn = document.querySelector('.login-btn');
const signupBtn = document.querySelector('.signup-btn');
const toggleAuth = document.querySelector('.toggle-auth span');
const toggleAuth2 = document.querySelector('.toggle-auth2 span');

function showLogin() {
  if (loginModal) loginModal.style.display = 'flex';
  if (signupModal) signupModal.style.display = 'none';
}
function showSignup() {
  if (signupModal) signupModal.style.display = 'flex';
  if (loginModal) loginModal.style.display = 'none';
}
function hideModals() {
  if (loginModal) loginModal.style.display = 'none';
  if (signupModal) signupModal.style.display = 'none';
}

if (loginBtn) loginBtn.addEventListener('click', showLogin);
if (signupBtn) signupBtn.addEventListener('click', showSignup);
if (toggleAuth) toggleAuth.addEventListener('click', showSignup);
if (toggleAuth2) toggleAuth2.addEventListener('click', showLogin);

closeButtons.forEach(btn => {
  btn.addEventListener('click', hideModals);
});

// Hide modals by default on load
hideModals();

// Optional: close modal when clicking outside modal-content
[loginModal, signupModal].forEach(modal => {
  if (modal) {
    modal.addEventListener('click', function(e) {
      if (e.target === modal) hideModals();
    });
  }
});