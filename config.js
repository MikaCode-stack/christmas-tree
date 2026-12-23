// EDIT THIS FILE to personalise the site.
// Keep text between backticks ` ` so apostrophes are safe.

window.TREE_CONFIG = {
  intro: {
    title: `Why would you need Abeto when you have a boyfriend like me?`,
    subtitle: `I made you your own tree do malin. (Mo pa kav laisse 1 sel gift moi)`,
    gif: `./assets/intro.gif`,
    gifAlt: `A funny GIF`,
    button: `Open`
  },

  tree: {
    label: `Merry Christmas, my love`, // shown above the tree; `` hides it
    hint: `Tap a present`,
    color: `#1f6137`,
    starColor: `#f2cd6b`,
    lights: `warm`,                    // `warm`, `multicolor` or `ice`
    snow: true,
    autoRotate: true
  },

  background: { center: `#edf6fb`, edge: `#c6dfef` },

  // One block per present, 1 to 12. Six to eight looks best.
  // focus: which part of the photo stays visible in the small square
  //        polaroid: `center`, `top`, `bottom`, `left` or `right`
  gifts: [
    {
      photo: `./assets/photos/photo1.jpg`,
      alt: `Runnn`,
      caption: `This year you accompanied me to my first ever trail race. You were my cheerleader and the best race partner I could have asked for. (Pa dir Dyl stp)`,
      paper: `#b3262e`,
      ribbon: `#f6e7c1`,
      focus: `center`
    },
    {
      photo: `./assets/photos/photo2.jpg`,
      alt: `Ki Vilain`,
      caption: `Each of your "ugly pics" is treasure to me. I love your smile G(to pli zoli!!!) :)))`,
      paper: `#2f6f4f`,
      ribbon: `#e3b04b`,
      focus: `top`
    },
    {
      photo: `./assets/photos/photo3.jpg`,
      alt: `Partner in crime`,
      caption: `Always by my side, through thick and thin. Meme kan ou pa konn Ollie, ou toujou la pou mwen.<3`,
      paper: `#e8d9b5`,
      ribbon: `#b3262e`,
      focus: `center`
    },
    {
      photo: `./assets/photos/photo4.jpg`,
      alt: `To more escapades`,
      caption: `Ik am not good at organising trips, but thank you for saying yess to my last minute ideas.`,
      paper: `#3f6c8f`,
      ribbon: `#f4efe6`,
      focus: `center`
    },
    {
      photo: `./assets/photos/photo5.jpg`,
      alt: `You, being cute`,
      caption: `No caption needed. Just look at you. Krake ar sa mo kuzinnn`,
      paper: `#c9973a`,
      ribbon: `#7a1c22`,
      focus: `bottom`
    },
    {
      photo: `./assets/photos/photo6.jpg`,
      alt: `La chasse a l'ours`,
      caption: `A notre prochaine chasse, notre premier Noel, et bien plus encore "_" kiss kiss<3`,
      paper: `#8e2a3b`,
      ribbon: `#e3b04b`,
      focus: `center`
    }
  ],

  ending: {
    enabled: true,
    message: `That's all of them. The real present is me.`
  }
};
