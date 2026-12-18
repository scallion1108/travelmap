export function CountedHeading({title,count}:{title:string;count:number}){
  return <h2 aria-label={`${title}（${count}）`}>{title} <span className="count-pill">{count}</span></h2>;
}
