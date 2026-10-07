// The website gallery's built-in photos. They are copied into the school's
// gallery (GalleryImage rows) the first time the portal Gallery page opens, so
// the portal lists exactly what the website shows and each photo can be
// edited or removed. Until then the public site API serves this list as is.

export interface DefaultGalleryPhoto {
  url: string;
  title: string;
  category: string;
  section: "PRIMARY" | "SECONDARY" | "BOTH";
  alt: string;
}

export const GALLERY_DEFAULTS_KEY = "galleryDefaultsImported";

export const DEFAULT_GALLERY: DefaultGalleryPhoto[] = [
  // Prime Rose Academy — light blue on dark blue uniform
  { url: "/images/prime-rose/hands-up-paint.jpg", title: "Hands up for art", category: "Students", section: "PRIMARY", alt: "Prime Rose pupils raising paint-covered hands in class" },
  { url: "/images/prime-rose/handprint-joy.jpg", title: "Handprint fun", category: "Students", section: "PRIMARY", alt: "Laughing Prime Rose pupils showing off their handprint art" },
  { url: "/images/prime-rose/art-class-teacher.jpg", title: "Art class", category: "Students", section: "PRIMARY", alt: "A Prime Rose teacher guiding pupils through a painting activity" },
  { url: "/images/prime-rose/hands-up-class.jpg", title: "Eager learners", category: "Students", section: "PRIMARY", alt: "Smiling Prime Rose pupils waving at their desks" },
  { url: "/images/prime-rose/colouring-fun.jpg", title: "Colouring time", category: "Students", section: "PRIMARY", alt: "Prime Rose nursery pupils colouring in their workbooks" },
  { url: "/images/prime-rose/pupil-portrait.jpg", title: "Ready to learn", category: "Students", section: "PRIMARY", alt: "A smiling Prime Rose pupil at her desk" },
  { url: "/images/prime-rose/classroom-clapping.jpg", title: "Morning prayer", category: "Students", section: "PRIMARY", alt: "A Prime Rose class saying a prayer together" },
  { url: "/images/prime-rose/teacher-guiding.jpg", title: "Guided learning", category: "Students", section: "PRIMARY", alt: "A Prime Rose teacher helping pupils with their classwork" },
  { url: "/images/prime-rose/teacher-helping.jpg", title: "One-to-one support", category: "Students", section: "PRIMARY", alt: "A Prime Rose teacher checking a pupil's work" },
  { url: "/images/prime-rose/writing-class.jpg", title: "Writing practice", category: "Students", section: "PRIMARY", alt: "Prime Rose pupils writing in their exercise books" },
  { url: "/images/prime-rose/reading-class.jpg", title: "Reading together", category: "Students", section: "PRIMARY", alt: "Prime Rose pupils reading at their desks" },
  { url: "/images/prime-rose/group-study.jpg", title: "Group study", category: "Students", section: "PRIMARY", alt: "Prime Rose pupils studying together in class" },
  { url: "/images/prime-rose/study-time.jpg", title: "Study time", category: "Facilities", section: "PRIMARY", alt: "A bright Prime Rose classroom during a lesson" },
  { url: "/images/prime-rose/music-ensemble.jpg", title: "Music ensemble", category: "Facilities", section: "PRIMARY", alt: "Prime Rose pupils with violins, recorders and keyboards" },
  { url: "/images/prime-rose/music-lesson.jpg", title: "Music lesson", category: "Facilities", section: "PRIMARY", alt: "A music teacher leading Prime Rose pupils on violin, recorder and keyboard" },
  { url: "/images/prime-rose/music-room.jpg", title: "The music room", category: "Facilities", section: "PRIMARY", alt: "Pupils rehearsing in the school music room" },
  { url: "/images/prime-rose/music-room-2.jpg", title: "Rehearsal", category: "Facilities", section: "PRIMARY", alt: "Pupils rehearsing with their music teacher" },
  // Unicorn Cosmopolitan — white shirt, grey, red tie
  { url: "/images/unicorn/students-laughing.jpg", title: "Friends for life", category: "Students", section: "SECONDARY", alt: "Unicorn Cosmopolitan students laughing together" },
  { url: "/images/unicorn/students-chatting.jpg", title: "Student life", category: "Students", section: "SECONDARY", alt: "Unicorn Cosmopolitan students chatting and smiling" },
  { url: "/images/unicorn/student-portrait.jpg", title: "Confident & ready", category: "Students", section: "SECONDARY", alt: "A smiling Unicorn Cosmopolitan student in uniform" },
  { url: "/images/unicorn/classroom.jpg", title: "In the classroom", category: "Students", section: "SECONDARY", alt: "Unicorn Cosmopolitan students at their desks during a lesson" },
  { url: "/images/unicorn/computer-lab.jpg", title: "Computer studies", category: "Facilities", section: "SECONDARY", alt: "Unicorn Cosmopolitan students working on laptops with their teacher" },
  { url: "/images/unicorn/computer-lab-2.jpg", title: "ICT lesson", category: "Facilities", section: "SECONDARY", alt: "A teacher guiding Unicorn Cosmopolitan students in the computer lab" },
  { url: "/images/unicorn/assembly.jpg", title: "Morning assembly", category: "Campus", section: "SECONDARY", alt: "Unicorn Cosmopolitan students lined up for assembly" },
  { url: "/images/unicorn/playground.jpg", title: "Break time", category: "Campus", section: "SECONDARY", alt: "Unicorn Cosmopolitan students on the playground swings" },
  { url: "/images/unicorn/playground-2.jpg", title: "On the playground", category: "Campus", section: "SECONDARY", alt: "Unicorn Cosmopolitan students relaxing at break" },
  { url: "/images/unicorn/flying-colours.jpg", title: "Flying colours", category: "Events", section: "SECONDARY", alt: "Unicorn Cosmopolitan students at the Flying Colours event" },
  { url: "/images/unicorn/spelling-bee-champion.jpg", title: "Spelling Bee medallist", category: "Events", section: "SECONDARY", alt: "A Unicorn Cosmopolitan student with her Nigeria Spelling Bee medal and certificate" },
  { url: "/images/unicorn/spelling-bee-medal.jpg", title: "Nigeria Spelling Bee 2026", category: "Events", section: "SECONDARY", alt: "A Unicorn Cosmopolitan student at the Nigeria Spelling Bee state level" },
  // Both schools together
  { url: "/images/shared/spelling-bee-team.jpg", title: "Spelling Bee team", category: "Events", section: "BOTH", alt: "Our pupils and students with their Nigeria Spelling Bee 2026 certificates" },
];
