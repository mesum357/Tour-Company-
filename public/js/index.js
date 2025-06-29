// Car filter logic for cars.ejs

document.addEventListener('DOMContentLoaded', function () {
  // For each filter bar on the page
  document.querySelectorAll('.carsfiltercenter').forEach(function(filterBar) {
    filterBar.addEventListener('click', function (e) {
      if (e.target.classList.contains('carsall')) {
        // Remove active from all
        filterBar.querySelectorAll('.carsall').forEach(function (el) {
          el.classList.remove('active-category');
        });
        e.target.classList.add('active-category');

        // Get the category name
        let category = e.target.textContent.trim().toLowerCase();
        // Map display names to section classes
        let sectionMap = {
          'recommended': 'Recommended',
          'fivestar': 'Five Star',
          'popular': 'Popular',
          'luxury': 'Luxury',
        };
        // Determine which section to show
        let sectionClass = null;
        if (category.includes('recommended')) sectionClass = 'Recommended';
        else if (category.includes('five')) sectionClass = 'Five Star';
        else if (category.includes('popular')) sectionClass = 'Popular';
        else if (category.includes('luxury')) sectionClass = 'Luxury';
        // If not a main category, show all
        if (!sectionClass || category === 'see all') {
          document.querySelectorAll('.carsmain').forEach(function (section) {
            section.style.display = '';
          });
        } else {
          document.querySelectorAll('.carsmain').forEach(function (section) {
            let heading = section.querySelector('.carstopleft h1');
            if (heading && heading.textContent.toLowerCase().includes(sectionClass.toLowerCase())) {
              section.style.display = '';
            } else {
              section.style.display = 'none';
            }
          });
        }
      }
    });
  });
});

