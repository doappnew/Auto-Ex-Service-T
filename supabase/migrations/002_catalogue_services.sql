-- Catalogue définitif : 10 services (sans prix : le prix est donné par devis)
alter table services add column if not exists position int not null default 0;

delete from services;

insert into services (category_id, slug, title, description, conditions, image_url, indicative_price_pi, requires_ownership_check, position)
select c.id, s.slug, s.title, s.description, s.conditions, '/services/' || s.slug || '.jpg', null, s.own, s.pos
from (values
  ('programmation','programmation-cles','Programmation de clés','Codage et appairage de clés électroniques pour votre véhicule.','Preuve de propriété du véhicule demandée.',true,1),
  ('serrurerie','reproduction-cles','Reproduction de clés','Duplication de clés automobiles à partir d''une clé existante.','Preuve de propriété du véhicule demandée.',true,2),
  ('serrurerie','fabrication-cles-perdues','Fabrication de clés perdues','Fabrication d''une nouvelle clé lorsque toutes les clés sont perdues.','Preuve de propriété du véhicule demandée.',true,3),
  ('serrurerie','ouverture-vehicules-bloques','Ouverture de véhicules bloqués','Ouverture d''un véhicule verrouillé, clés oubliées ou perdues à l''intérieur.','Vérification du droit d''accès au véhicule avant toute intervention.',true,4),
  ('programmation','programmation-telecommande','Programmation de télécommande','Appairage et programmation de télécommandes de véhicule.','Preuve de propriété du véhicule demandée.',true,5),
  ('diagnostic','diagnostic-electronique','Diagnostic électronique','Lecture des codes défauts et analyse des systèmes électroniques.',null,false,6),
  ('diagnostic','diagnostic-antidemarrage','Diagnostic antidémarrage','Détection et analyse des problèmes du système antidémarrage.','Intervention dans un cadre autorisé uniquement.',true,7),
  ('serrurerie','reparation-serrure','Réparation de serrure','Réparation de serrures et de barillets de véhicule.','Preuve de propriété du véhicule demandée.',true,8),
  ('programmation','programmation-calculateur','Programmation de calculateur','Programmation de calculateurs et modules électroniques compatibles.','Preuve de propriété du véhicule demandée.',true,9),
  ('assistance','assistance-automobile','Assistance automobile','Aide en cas de problème de clé, intervention sur site ou en atelier.',null,false,10)
) as s(cat, slug, title, description, conditions, own, pos)
join service_categories c on c.slug = s.cat;
