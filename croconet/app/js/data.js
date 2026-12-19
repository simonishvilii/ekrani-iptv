/* Fixed lists from the Android app: genres (with their CDN pictures) and the catalog filters. */
var Data = (function () {
  'use strict';
  var G = 'https://cdn.croconet.cam/genres/uploads/';
  var genres = [
    ['ანიმაციური', 'Animated', '29/twyDMhn'], ['ბიოგრაფიული', 'Biographical', '512/t5BmLjc'], ['დრამა', 'Drama', '226/tWxkbyJ'],
    ['დოკუმენტური', 'Documentary', '422/tbFUduR'], ['დეტექტივი', 'Detective', '822/trB40p1'], ['ეროტიკული', 'Erotic', '701/tRovczl'],
    ['ვესტერნი', 'Western', '781/tTgUo75'], ['თრილერი', 'Thriller', '767/tgCtYap'], ['თურქული სერიალები', 'Turkish Series', '255/tac438O'],
    ['თურქული ფილმები', 'Turkish Movies', '555/tCITLji'], ['ისტორიული', 'Historical', '55/teTxKFL'], ['ინტელექტუალური', 'Intellectual', '829/tgnnn3H'],
    ['კომედია', 'Comedy', '758/t73ulc1'], ['კრიმინალური', 'Crime', '674/t3jjWzJ'], ['მაგიური', 'Magic', '632/thHXF1v'],
    ['მისტიკა', 'Mystique', '46/tLu4ums'], ['მისტიური', 'Mystery', '609/tCyqape'], ['მძაფრ-სიუჟეტიანი', 'Action', '674/t3jjWzJ'],
    ['მელოდრამა', 'Melodrama', '28/tSO124n'], ['მიუზიკლი', 'Musical', '121/tpSfM2F'], ['მუსიკალური', 'Musical', '181/ty9DUmp'],
    ['მოკლემეტრაჟიანი', 'Short Film', '570/tLWliwQ'], ['რომანტიკა', 'Romance', '673/tc8EJtf'], ['საახალწლო', 'New Year', '12/tNb8LSI'],
    ['სამეცნიერო', 'Science', '764/tH0C2Kf'], ['საბავშვო', 'Children', '16/t9Z6SqD'], ['სათავგადასავლო', 'Adventure', '813/tR7OySJ'],
    ['საბრძოლო ხელოვნება', 'Martial Arts', '367/tPgnPjF'], ['საშინელებათა', 'Horror', '234/tRiMtmT'], ['საომარი', 'War', '251/tMWh1XR'],
    ['საოჯახო', 'Family', '227/tQXhDuK'], ['სპორტული', 'Sports', '819/tM2zSaR'], ['ფენტეზი', 'Fantasy', '699/tns9uFW'],
    ['ფანტასტიკა', 'Fiction', '683/tEQJhSH'], ['ქართული', 'Georgian', '672/ti9RRIz']
  ].map(function (g) { return { name: g[0], eng: g[1], image: G + g[2] + '_mini.webp' }; });

  var types = [
    { type: 0, name: 'ფილმები', icon: 'movie' },
    { type: 1, name: 'სერიალები', icon: 'tv' },
    { type: 2, name: 'ანიმაციები', icon: 'sparkle' },
    { type: 3, name: 'ანიმეები', icon: 'anime' }
  ];

  var years = [];
  for (var y = new Date().getFullYear() + 2; y >= 1930; y--) years.push({ v: String(y), l: String(y) });

  var filters = [
    { key: 'genres', name: 'ჟანრი', options: genres.map(function (g) { return { v: g.name, l: g.name }; }) },
    { key: 'languages', name: 'გახმოვანება', options: [
      { v: 'ქართულად', l: 'ქართულად' }, { v: 'ინგლისურად', l: 'ინგლისურად' }, { v: 'რუსულად', l: 'რუსულად' }] },
    { key: 'years', name: 'წელი', options: years },
    { key: 'imdbs', name: 'IMDb', options: [9, 8, 7, 6, 5, 4, 3, 2, 1].map(function (n) { return { v: String(n), l: n + '.0+' }; }) },
    { key: 'addons', name: 'დამატებები', options: ['ჩვენ სერვერზე', 'ჩვენი გახმოვანებული', 'ქართულად', 'ინგლისურად', 'HD', '2K', '4K', '16+', '18+', 'ანონსი']
      .map(function (a) { return { v: a, l: a }; }) }
  ];

  return { genres: genres, types: types, filters: filters };
})();
