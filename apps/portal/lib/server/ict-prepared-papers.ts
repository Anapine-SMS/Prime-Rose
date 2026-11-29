import type { PracticalCriterion, ObjectiveQuestion, ExamSection } from "../ict-exam";

const q = (id: number, text: string, choices: string[], answer: string, image?: {src:string;alt:string}): ObjectiveQuestion => ({id:`q${id}`,text,options:choices.map((text,i)=>({label:String.fromCharCode(65+i),text})),answer,...(image?{image}:{})});
const graphic = (name: string, alt: string) => {
 const aliases:Record<string,string>={triangle:"script-a",square:"script-b",rectangle:"script-c",circle:"script-d","triangle-repeat-blank":"script-e","square-turn-blank":"script-f"};
 return {src:`/ict-assets/pictoblox/${aliases[name]??name}.svg`,alt};
};
export const secondaryQuestions: ObjectiveQuestion[] = [
 q(1,"What does HTML stand for?",["High Text Machine Language","HyperText Markup Language","Home Tool Marking Language","Hyperlink Transfer Main Language"],"B"),
 q(2,"Which declaration normally appears at the beginning of an HTML5 document?",["<body>","<title>","<!DOCTYPE html>","</html>"],"C"),
 q(3,"Which element is the main container for an HTML page?",["<html>","<p>","<img>","<a>"],"A"),
 q(4,"What is the main purpose of the <head> section?",["To hold only pictures","To show every paragraph","To create navigation links automatically","To contain information about the page, such as its title"],"D"),
 q(5,"Where does the text inside <title> usually appear?",["As the first paragraph","On the browser tab","Inside every image","At the bottom of the page"],"B"),
 q(6,"Which section contains the main visible content of a webpage?",["<!DOCTYPE html>","<head>","<body>","<title>"],"C"),
 q(7,"Which tag represents the highest-level heading?",["<h1>","<h6>","<p>","<a>"],"A"),
 q(8,"Which tag is suitable for a subheading below a main <h1> heading?",["<img>","<head>","<title>","<h2>"],"D"),
 q(9,"Which tag creates a paragraph?",["<h1>","<a>","<p>","<img>"],"C"),
 q(10,"Which example correctly opens and closes a paragraph?",["<p>Hello<p>","<p>Hello</p>","</p>Hello<p>","<paragraph>Hello</paragraph>"],"B"),
 q(11,"Which tag creates a hyperlink?",["<p>","<img>","<head>","<a>"],"D"),
 q(12,"Which attribute gives an anchor its destination?",["href","src","alt","titletext"],"A"),
 q(13,"Which tag displays an image on a webpage?",["<picturetext>","<a>","<img>","<p>"],"C"),
 q(14,"Which image attribute gives the location of the image file?",["href","src","heading","idtext"],"B"),
 q(15,"Which attribute puts inline styling inside an opening HTML tag?",["href","src","titletext","style"],"D"),
 q(16,"Which HTML element normally has no separate closing tag?",["<img>","<p>","<h1>","<a>"],"A"),
 q(17,"Which example correctly sets the browser-tab title?",["<body>School Club</body>","<h1>School Club</h1>","<title>School Club</title>","<img title=School Club>"],"C"),
 q(18,"Which example correctly creates a main heading?",["<h1>Welcome</h2>","<h1>Welcome</h1>","<p>Welcome</h1>","<head>Welcome</head>"],"B"),
 q(19,"How should you create two separate paragraphs?",["Use one <img> tag","Put the text in <title>","Use one <h1> tag for both","Use two separate <p>...</p> elements"],"D"),
 q(20,"Which example correctly creates a link with the text Home?",["<a href=\"home.html\">Home</a>","<img href=\"home.html\">Home</img>","<p src=\"home.html\">Home</p>","<a src=\"home.html\">Home</a>"],"A"),
 q(21,"Which inline style centres the text in a heading?",["color: center;","font-size: center;","text-align: center;","background-color: center;"],"C"),
 q(22,"How can you create two navigation links without using a list?",["Use two <title> elements","Place two <a>...</a> elements next to one another","Use one <img> element","Use two closing body tags"],"B"),
 q(23,"Which inline style makes text blue?",["color: blue;","text-align: blue;","font-size: blue;","font-weight: blue;"],"A"),
 q(24,"Which inline style makes text bold?",["text-align: bold;","color: bold;","font-size: bold;","font-weight: bold;"],"D"),
 q(25,"Where should visible headings and paragraphs normally be placed?",["Only inside <title>","Inside <body>","Before the doctype","Outside the <html> element"],"B"),
 q(26,"Which filename is suitable for an HTML webpage?",["index.mp3","index.jpg","index.html","index.docx"],"C"),
 q(27,"Which inline style sets text to a size of 18 pixels?",["font-size: 18px;","color: 18px;","text-align: 18px;","font-weight: 18px;"],"A"),
 q(28,"Which example displays an image using its file location?",["<img href=\"books.png\">","<image href=\"books.png\">","<img image=\"books.png\">","<img src=\"books.png\">"],"D"),
 q(29,"Which inline style gives the page a light-yellow background?",["color: lightyellow;","background-color: lightyellow;","font-weight: lightyellow;","text-align: lightyellow;"],"B"),
 q(30,"Which order matches a basic HTML document blueprint?",["body, doctype, title, html","p, img, head, doctype","doctype, html, head, body","title, p, html, doctype"],"C"),
];

export const primaryQuestions: ObjectiveQuestion[] = [
 q(1,"What is the scripting area in PictoBlox?",["The place where you arrange and join code blocks","The place where sound leaves a speaker","A folder for photographs","The computer's keyboard"],"A"),
 q(2,"What is the Stage?",["The list of all extensions","The area where sprites act and drawings appear","The place where you type a password","The computer's battery"],"B"),
 q(3,"What is a sprite?",["A type of computer cable","A printed book","A character or object that can be programmed","The green flag button"],"C"),
 q(4,"What is the Blocks Palette used for?",["Viewing the computer's clock","Changing the keyboard","Opening a web browser","Choosing code blocks to drag into the scripting area"],"D"),
 q(5,"What is a backdrop?",["The background picture of the Stage","The name of a loop","A sound recording","A keyboard shortcut"],"A"),
 q(6,"What usually happens when you click the green flag?",["All sprites are deleted","Scripts beginning with 'when green flag clicked' start running","The computer shuts down","The Stage becomes a keyboard"],"B"),
 q(7,"Which category contains the move and turn blocks?",["Sound","Looks","Motion","Variables"],"C"),
 q(8,"Which tab do you use to arrange coding blocks?",["Costumes","Sounds","Backdrops only","Code"],"D"),
 q(9,"If your drawing lesson uses a Pencil sprite instead of the default character, what should you do?",["Delete the default sprite if instructed, then choose the Pencil sprite","Delete the entire application","Remove the Code tab","Turn off the monitor"],"A"),
 q(10,"Which extension provides blocks for drawing lines on the Stage?",["Music","Pen","Translate","Video Sensing"],"B"),
 q(11,"Why might you add an XY-grid backdrop for a drawing lesson?",["To make the sprite play music","To remove all code blocks","To help see positions using x and y coordinates","To change the keyboard letters"],"C"),
 q(12,"Which Stage position is its centre?",["x: 100, y: 100","x: 240, y: 180","x: -240, y: -180","x: 0, y: 0"],"D"),
 q(13,"What does the block shown below do?",["Moves the sprite forward 10 steps in its current direction","Turns the sprite 10 degrees","Changes the backdrop","Makes the sprite disappear"],"A",graphic("move-10","PictoBlox Motion block: move 10 steps")),
 q(14,"What does the block shown below do?",["Moves the sprite 90 steps","Turns the sprite clockwise through 90 degrees","Draws a circle by itself","Erases the Stage background"],"B",graphic("turn-90","PictoBlox Motion block: turn clockwise 90 degrees")),
 q(15,"What happens after the block shown below when the sprite moves?",["The sprite changes costume","Every drawing disappears","The pen can leave a line along the sprite's path","The computer stops running"],"C",graphic("pen-down","PictoBlox Pen block: pen down")),
 q(16,"What does the block shown below do?",["Deletes the sprite","Deletes the backdrop","Moves the sprite to the centre","Lifts the pen so movement no longer draws a line"],"D",graphic("pen-up","PictoBlox Pen block: pen up")),
 q(17,"What does the block shown below remove?",["Existing pen drawings and stamps","The PictoBlox application","Every saved file on the computer","The Blocks Palette"],"A",graphic("erase-all","PictoBlox Pen block: erase all")),
 q(18,"What does the block shown below do?",["Makes 0 sprites","Moves the sprite to the centre of the Stage","Turns the sprite 180 degrees","Changes the pen colour"],"B",graphic("goto-origin","PictoBlox Motion block: go to x 0 y 0")),
 q(19,"What does a repeat block do?",["Deletes the instructions inside it","Runs every instruction backwards","Runs the enclosed instructions a specified number of times","Changes every block into a sprite"],"C",graphic("repeat-3","PictoBlox Control block: repeat 3")),
 q(20,"The pen is down. Which shape will this block arrangement draw?",["A circle","A rectangle with unequal neighbouring sides","A five-sided shape","An equilateral triangle"],"D",graphic("triangle","PictoBlox blocks: repeat 3, move 100 steps, turn clockwise 120 degrees")),
 q(21,"In the usual repeat-based triangle script, which turn angle should follow each equal side?",["120 degrees","90 degrees","60 degrees","1 degree"],"A"),
 q(22,"The pen is down. Which shape will this block arrangement draw?",["A triangle","A square","A circle","A straight line only"],"B",graphic("square","PictoBlox blocks: repeat 4, move 100 steps, turn clockwise 90 degrees")),
 q(23,"The pen is down. Which shape will this block arrangement draw?",["A triangle","A circle","A rectangle with sides 120 and 60 steps","A square with four 120-step sides"],"C",graphic("rectangle","PictoBlox blocks: repeat 2, move 120, turn 90, move 60, turn 90")),
 q(24,"The pen is down. What does this arrangement produce?",["An exact three-sided triangle","A straight line","A square","A close approximation to a circle, using many tiny moves and turns"],"D",graphic("circle","PictoBlox blocks: repeat 360, move 1 step, turn clockwise 1 degree")),
 q(25,"Which number belongs in the repeat block to draw a triangle using equal moves and 120-degree turns?",["3","4","2","360"],"A",graphic("triangle-repeat-blank","PictoBlox triangle loop with the repeat count replaced by a question mark")),
 q(26,"Which angle completes this square-drawing script?",["120 degrees","90 degrees","60 degrees","1 degree"],"B",graphic("square-turn-blank","PictoBlox square loop with the clockwise turn angle replaced by a question mark")),
 q(27,"Which sequence is a sensible way to start a fresh drawing without an unwanted joining line?",["Pen down, move to the start, then erase all","Move randomly and never lift the pen","Pen up, erase all, go to the start, then pen down","Delete the Stage, then close PictoBlox"],"C"),
 q(28,"A sprite must move to a new starting position without drawing a line. Which block should come before that movement?",["pen down","repeat 10","move 10 steps","pen up"],"D"),
 q(29,"The pen is down. Which arrangement below draws a square?",["Arrangement A","Arrangement B","Arrangement C","Arrangement D"],"B",graphic("arrangements","Four PictoBlox scripts labelled A, B, C and D; read the move, turn and repeat values in each.")),
 q(30,"Why does the rectangle script use one longer move and one shorter move inside a repeat 2 loop?",["To draw a triangle","To draw two pairs of opposite sides with unequal neighbouring lengths","To remove the Pencil sprite","To change the backdrop each time"],"B"),
];

export const SOCIAL_IMAGE_PATH = "/ict-assets/social-club.svg";
const rule = (id:string,label:string,kind:PracticalCriterion["kind"],points:number,selector="",expected="",property="",minCount=1): PracticalCriterion => ({id,label,kind,points,selector,expected,property,minCount});
export const socialRubric: PracticalCriterion[] = [
 rule("structure","Complete HTML5 blueprint","document",4),
 rule("title","My School Website title","text",2,"head > title","My School Website"),
 rule("h1","Main heading","text",2,"body h1","Welcome to Unicorn Cosmopolitan College"),
 rule("heading-0","About Our School","text",1,"body h2","About Our School"),
 rule("heading-1","What We Enjoy at School","text",1,"body h2","What We Enjoy at School"),
 rule("heading-2","Learning Together","text",1,"body h2","Learning Together"),
 rule("p1","First paragraph","text",3,"body p","My school is Unicorn Cosmopolitan College. Our school is a place where we learn and grow. Our teachers help us understand new things. I am happy to be a student of this school."),
 rule("p2","Second paragraph","text",3,"body p","We enjoy learning ICT, reading books and working together. In our ICT lessons, we learn how to create beautiful web pages using HTML."),
 rule("paragraphs","Exactly two paragraphs","count",1,"body p","","",2),
 rule("break","Line break after school name","element",1,"body p br"),
 rule("rules","Two horizontal rules","element",1,"body hr","","",2),
 rule("link-home","Home practice link","text",1,"body a[href=\"#\"]","Home"),
 rule("link-about","About practice link","text",1,"body a[href=\"#\"]","About"),
 rule("link-contact","Contact practice link","text",1,"body a[href=\"#\"]","Contact"),
 rule("image-src","Supplied school illustration","attribute",3,"body img","/ict-assets/social-club.svg","src"),
 rule("no-lists","Separate navigation anchors without lists","absent",1,"body ul, body ol, body li"),
 rule("body-bg","body inline background-color: lightyellow","inline-style",1,"body","lightyellow","background-color",1),
 rule("h1-background-color","body h1 inline background-color: red","inline-style",1,"body h1","red","background-color",1),
 rule("h1-color","body h1 inline color: white","inline-style",1,"body h1","white","color",1),
 rule("h1-text-align","body h1 inline text-align: center","inline-style",1,"body h1","center","text-align",1),
 rule("h1-font-size","body h1 inline font-size: 32px","inline-style",1,"body h1","32px","font-size",1),
 rule("h1-font-weight","body h1 inline font-weight: bold","inline-style",1,"body h1","bold","font-weight",1),
 rule("h2-color","body h2 inline color: blue","inline-style",1,"body h2","blue","color",3),
 rule("h2-font-size","body h2 inline font-size: 24px","inline-style",1,"body h2","24px","font-size",3),
 rule("h2-font-weight","body h2 inline font-weight: bold","inline-style",1,"body h2","bold","font-weight",3),
 rule("p-color","body p inline color: black","inline-style",1,"body p","black","color",2),
 rule("p-font-size","body p inline font-size: 18px","inline-style",1,"body p","18px","font-size",2),
 rule("a-color","body a inline color: blue","inline-style",1,"body a","blue","color",3),
 rule("a-font-weight","body a inline font-weight: bold","inline-style",1,"body a","bold","font-weight",3),
];
export const socialPracticalTask = "MY SCHOOL WEBSITE — HTML PRACTICAL (40 marks)\nYou are required to create a neat school website page for Unicorn Cosmopolitan College. Follow these instructions.\n\n1. Use the complete HTML blueprint: <!DOCTYPE html>, <html>, <head>, <title> and <body>, with closing tags where needed. Set the title to: My School Website\n2. Inside <body>, create an <h1> containing: Welcome to Unicorn Cosmopolitan College\n3. Below it, create three separate navigation links using <a>. Their texts must be Home, About and Contact. Use href=\"#\" for each practice link; no extra pages or targets are required. Place the links beside one another. Do NOT use <ul>, <ol> or <li>.\n4. Add an <hr> below the navigation links.\n5. Create an <h2> containing: About Our School\n6. Below it, create a <p> containing:\nMy school is Unicorn Cosmopolitan College. Our school is a place where we learn and grow. Our teachers help us understand new things. I am happy to be a student of this school.\nInsert <br> immediately after the sentence: My school is Unicorn Cosmopolitan College.\n7. Create another <h2> containing: What We Enjoy at School\n8. Below it, create a second <p> containing:\nWe enjoy learning ICT, reading books and working together. In our ICT lessons, we learn how to create beautiful web pages using HTML.\n9. Add another <hr> after this paragraph.\n10. Create an <h2> containing: Learning Together\n11. Below it, insert one <img> using src=\"/ict-assets/social-club.svg\". This image is provided inside the exam app; no download is needed.\n\nINLINE STYLING\nPut style=\"...\" inside the appropriate opening tag. Use these exact CSS rules, separated by semicolons:\n12. <body>: background-color: lightyellow;\n13. <h1>: background-color: red; color: white; text-align: center; font-size: 32px; font-weight: bold;\n14. Every <h2>: color: blue; font-size: 24px; font-weight: bold;\n15. Both <p> elements: color: black; font-size: 18px;\n16. All three <a> elements: color: blue; font-weight: bold;\n\nExample of inline styling:\n<p style=\"color: green; font-size: 18px;\">Example paragraph</p>\n\nClick Preview to check your page before submitting. Use exactly two paragraphs.\nObjectives: 30 marks. Practical: 40 marks. Total: 70 marks. Time for both sections together: 1 hour 15 minutes.";

export function questionsToText(questions: ObjectiveQuestion[]): string {
 return questions.map((q,i)=>`${i+1}. ${q.text}${q.image?`\n[Image: ${q.image.src} | ${q.image.alt}]`:""}\n${q.options.map(o=>`${o.label}. ${o.text}`).join("\n")}\nAnswer: ${q.answer}`).join("\n\n");
}
export function preparedPapers() {
 const paper = (section:ExamSection,title:string,questions:ObjectiveQuestion[]) => ({section,title,durationMinutes:75,classIds:[],questionText:questionsToText(questions),instructions:section==="PRIMARY"?"Answer all 30 PictoBlox objective questions. Study each block diagram carefully. Your practical is conducted physically with your examiner. Time allowed: 1 hour 15 minutes.":"Answer all 30 HTML objective questions and complete the school-website HTML practical. Objectives: 30 marks. Practical: 40 marks. Total: 70 marks. Time allowed for both sections together: 1 hour 15 minutes. Use the supplied image URL; no download is needed.",practicalTask:section==="SECONDARY"?socialPracticalTask:"",practicalMax:section==="SECONDARY"?40:0,practicalRubric:section==="SECONDARY"?socialRubric:[],starterHtml:"",opensAt:"",closesAt:""});
 return [paper("SECONDARY","Secondary ICT — School Website Practical (40 Marks)",secondaryQuestions),paper("PRIMARY","Primary ICT — PictoBlox Examination",primaryQuestions)];
}
