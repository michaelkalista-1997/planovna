const wordNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const elements = (node, tag) => Array.from(node.getElementsByTagNameNS(wordNS, tag));
const sum = (rows, key) => rows.reduce((total,row) => total + (Number.isFinite(Number(row[key])) ? Number(row[key]) : 0),0);
const target = plan => plan.grade === 4 ? 60 : 68;
const explicitPlanTerms = plan => plan.custom || plan.rows.length>0&&plan.rows.every(row=>row.term===0||row.term===1);
const termRows = (plan,term) => explicitPlanTerms(plan) ? plan.rows.filter(row=>row.term===term) : plan.rows.slice(term*4,term*4+4);
const planned = plan => sum(plan.rows,"hours");
const blank = value => value.trim() || "……………………";
function replaceText(node, value) {
  const [first, ...others] = elements(node,"t");
  first.textContent = value;
  for (const other of others) other.textContent = "";
}
function appendCourseLink(cell, course, relationships) {
  const doc = cell.ownerDocument;
  const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const reference = "haxagon" + course.id;
  if (!relationships.querySelector('[Id="' + reference + '"]')) {
    const relationship = relationships.createElementNS(relationships.documentElement.namespaceURI, "Relationship");
    relationship.setAttribute("Id", reference);
    relationship.setAttribute("Type", officeRel + "/hyperlink");
    relationship.setAttribute("Target", course.url);
    relationship.setAttribute("TargetMode", "External");
    relationships.documentElement.append(relationship);
  }

  const paragraph = doc.createElementNS(wordNS, "w:p");
  const run = text => {
    const node = doc.createElementNS(wordNS, "w:r");
    const label = doc.createElementNS(wordNS, "w:t");
    label.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
    label.textContent = text;
    node.append(label);
    return node;
  };
  const link = doc.createElementNS(wordNS, "w:hyperlink");
  link.setAttributeNS(officeRel, "r:id", reference);
  const title = run(course.name);
  const props = doc.createElementNS(wordNS, "w:rPr");
  for (const [tag, value] of [["color", "125179"], ["u", "single"]]) {
    const property = doc.createElementNS(wordNS, "w:" + tag);
    property.setAttributeNS(wordNS, "w:val", value);
    props.append(property);
  }
  title.prepend(props);
  link.append(title);
  paragraph.append(run("Haxagon · "), link);
  if (course.note) paragraph.append(run(" – " + course.note));
  cell.append(paragraph);
}
function wordFile(plans) {
  const archive = fflate.unzipSync(Uint8Array.from(atob(templateBase64), char => char.charCodeAt(0)));
  const doc = new DOMParser().parseFromString(fflate.strFromU8(archive["word/document.xml"]), "application/xml");
  const relPath = "word/_rels/document.xml.rels";
  const relationships = new DOMParser().parseFromString(fflate.strFromU8(archive[relPath]), "application/xml");
  const body = elements(doc,"body")[0];
  const original = body.cloneNode(true);
  body.replaceChildren();
  for (const plan of plans) {
    const courses = haxagonCourses(programId, plan);
    let start = 1;
    for (const [term, heading] of plan.terms.entries()) {
      const page = original.cloneNode(true);
      const paragraphs = Array.from(page.children).filter(el => el.localName === "p");
      const tags = (idx) => elements(paragraphs[idx],"t");
      if (body.firstChild) {
        const props = elements(paragraphs[0],"pPr")[0];
        props.prepend(doc.createElementNS(wordNS,"w:pageBreakBefore"));
      }
      tags(1)[1].textContent = plan.name;
      const program = programs[programId];
      tags(2)[1].textContent = program.name + (program.qualification ? " ("+program.qualification+")" : "");
      const meta = tags(3);
      meta[1].textContent = plan.grade + ".";
      meta[3].textContent = plan.custom ? " "+blank(plan.weekly)+" " : " 2 ";
      meta[6].textContent = blank(plan.year);
      meta.slice(7).forEach(el => el.textContent = "");
      const table = elements(page,"tbl")[0];
      const rows = elements(table,"tr");
      const makeRow = (values, prototype = rows[1]) => {
        const row = prototype.cloneNode(true);
        elements(row,"tc").forEach((cell,index) => replaceText(cell,values[index]));
        table.append(row);
        return row;
      };
      rows.slice(1).forEach(el => el.remove());
      const note = (value) => {
        const para = paragraphs[2].cloneNode(true);
        replaceText(para,value);
        elements(para,"tab").forEach(tab => tab.remove());
        table.before(para);
      };
      note((term+1) + ". pololetí" + (heading ? " – " + heading : ""));
      if(plan.link) note("Návaznost: " + plan.link);
      if (!plan.custom && plan.grade === 4) note("Plánovací předpoklad pro maturitní ročník: 30 týdnů (17 + 13), 60 hodin. Upřesní škola.");
      if (plan.type === "net") note("Týdně 2 hodiny prezenčně + 1 hodina řízeného samostudia. Rozvrh čísluje prezenční hodiny.");
      const blocks = termRows(plan,term);
      const describedSkills = new Set();
      for (const block of blocks) {
        const end = start + block.hours - 1;
        const detail = [block.title+(block.activity || block.skill ? "." : ""), block.activity, docSkillText(block.skill,describedSkills)].filter(Boolean).join(" ") +
          (plan.type === "net" ? " Samostudium: " + block.study + " h." : "");
        const row = makeRow([start+"–"+end,detail,String(block.hours)]);
        for (const course of courses.filter(item => item.row === block)) {
          appendCourseLink(elements(row,"tc")[1], course, relationships);
        }
        start = end+1;
      }
      makeRow(["Celkem za pololetí",blocks.length ? String(sum(blocks,"hours")) : ""],rows.at(-1));
      if (term === 1) makeRow(["Celkem za školní rok",plan.rows.length ? String(planned(plan)) : ""],rows.at(-1));
      if (plan.type === "net") makeRow(["Samostudium za pololetí / rok",sum(blocks,"study")+" / "+sum(plan.rows,"study")],rows.at(-1));
      const signature = tags(4);
      signature[1].textContent = "V Praze dne: " + blank(plan.date);
      signature.slice(2).forEach(el => el.textContent = "");
      signature[4].textContent = "Schválil/a: " + blank(plan.approval);
      paragraphs.slice(5).forEach(el => el.remove());
      elements(page,"sectPr")[0].remove();
      body.append(...Array.from(page.children));
    }
  }
  body.append(elements(original,"sectPr")[0].cloneNode(true));
  archive["word/document.xml"] = fflate.strToU8(new XMLSerializer().serializeToString(doc));
  archive[relPath] = fflate.strToU8(new XMLSerializer().serializeToString(relationships));
  return fflate.zipSync(archive);
}
function downloadPlans(list) {
  const url = URL.createObjectURL(new Blob([wordFile(list)], {type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = (list.length === 1 ? "TP-"+(list[0].custom ? list[0].name : list[0].code).replace(/[^\p{L}\p{N}-]+/gu,"-").slice(0,90)+"-"+list[0].grade : "Tematicke-plany-"+programId.toUpperCase()) + ".docx";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url),5000);
}
